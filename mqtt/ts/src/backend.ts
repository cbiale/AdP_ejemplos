// Backend con almacenamiento y API HTTP (diapositivas "Ejemplo de uso de wildcards" y
// "Persistencia de sesión y encolamiento").
// Del lado MQTT es un suscriptor con el comodín multinivel #: campo/# recibe todo lo que
// cuelga de campo/, sea cual sea la cantidad de niveles (temp, eventos, estado de todos
// los lotes). Guarda cada valor y lo ofrece por HTTP con Express.
//
// El retenido solo conserva el ÚLTIMO mensaje de cada topic: para tener historial hace
// falta alguien que guarde todo. Para no perder nada mientras el backend está caído:
//   - sesión persistente (Client ID fijo, Clean Start = 0, Session Expiry), y
//   - QoS 1 en lo que no se puede perder (los eventos de sensor.ts).
// El broker encola los QoS 1 y 2 que llegan con el backend desconectado y se los entrega
// al volver. Con QoS 0 el estándar deja elegir al broker: EMQX también los encola (opción
// mqtt.mqueue_store_qos0, activada por defecto) y Mosquitto no (queue_qos0_messages
// false por defecto). Por eso lo que no se puede perder va con QoS 1, sin depender del
// broker. Las temperaturas llevan Message Expiry de 60 s: las más viejas se descartan.
//
// Uso: npm run backend   (y en otra terminal npm run sensor, o el ESP32 mqtt_sensor)
//      PUERTO=8080 npm run backend   (otro puerto HTTP; por defecto 3000)
//
// Consultas:
//   curl localhost:3000/dispositivos                     lista, con estado y magnitudes
//   curl localhost:3000/dispositivos/lote1               estado y último valor de cada magnitud
//   curl localhost:3000/dispositivos/lote1/temp          historial (los últimos 100)
//   curl localhost:3000/dispositivos/lote1/temp/ultimo   último valor
//   curl localhost:3000/dispositivos/lote9               404: no existe
//
// Esperado en la consola:
//   MQTT conectado; sessionPresent=false     <- true si vuelve antes de 1 h
//   suscripto a campo/# con QoS 1
//   campo/lote1/estado = online (retenido)
//   campo/lote1/temp = 22.3
//
// Para probar la sesión persistente: cortar el backend con Ctrl+C, esperar unos 15 s con
// el sensor corriendo y volver a levantarlo. Muestra sessionPresent=true y recibe de
// golpe lo publicado mientras estaba caído: los eventos (QoS 1) y, con EMQX, también
// las temperaturas (QoS 0). Con Mosquitto llegarían solo los eventos.
import express, { type Request, type Response } from "express";
import mqtt from "mqtt";
import { MQTT_URL } from "./config.js";

// Puerto HTTP de la API
const PUERTO = Number(process.env.PUERTO ?? 3000);
// Valores que se guardan por magnitud. Al llegar al tope se descarta el más viejo
const MAX_HISTORIAL = 100;

// ---------------------------------------------------------------------------
// Almacenamiento en memoria. Se pierde al cerrar el programa: en producción iría a
// una base de datos (PostgreSQL con TimescaleDB, InfluxDB, etc.)
// ---------------------------------------------------------------------------

// Un valor recibido, con la hora de llegada al backend
interface Medicion {
  fecha: Date;
  valor: unknown; // número, texto u objeto JSON, según lo que publicó el dispositivo
}

// Lo que se sabe de un dispositivo (un lote)
interface Dispositivo {
  // Último estado publicado (online/offline). retenido: llegó como retenido al
  // suscribirse, así que puede ser anterior al arranque del backend
  estado?: { valor: string; fecha: Date; retenido: boolean };
  // Historial por magnitud: "temp" -> [...], "eventos" -> [...]
  mediciones: Map<string, Medicion[]>;
}

// id del dispositivo -> datos. El id es el segundo nivel del topic: campo/<id>/...
const dispositivos = new Map<string, Dispositivo>();

/**
 * Interpreta el payload. MQTT es agnóstico de los datos: el payload son bytes y el
 * formato lo acuerdan publicador y suscriptor. Acá:
 * - si es JSON válido, se usa el valor (incluye números: "22.3" -> 22.3);
 * - si no, queda como texto ("online").
 */
function interpretar(payload: Buffer): unknown {
  const texto = payload.toString();
  try {
    return JSON.parse(texto);
  } catch {
    return texto;
  }
}

/** Devuelve el dispositivo con ese id; si no existe, lo crea vacío. */
function obtenerDispositivo(id: string): Dispositivo {
  let d = dispositivos.get(id);
  if (!d) {
    d = { mediciones: new Map() };
    dispositivos.set(id, d);
  }
  return d;
}

// ---------------------------------------------------------------------------
// MQTT
// ---------------------------------------------------------------------------

// 1. Conectarse al broker con sesión persistente
const cliente = mqtt.connect(MQTT_URL, {
  protocolVersion: 5,
  // Client ID fijo: el broker guarda la sesión asociada a este ID
  clientId: "backend-almacen",
  // Clean Start = 0: retomar la sesión si existe
  clean: false,
  // Session Expiry Interval: el broker guarda la sesión (y encola los QoS 1 y 2)
  // hasta 1 h después de la desconexión
  properties: { sessionExpiryInterval: 3600 },
});

// 2. Suscribirse al conectar. Con la sesión recuperada (sessionPresent = true) el
//    broker ya tiene la suscripción; repetirla no duplica nada y cubre el caso en que
//    la sesión haya vencido
cliente.on("connect", (connack) => {
  console.log(`MQTT conectado; sessionPresent=${connack.sessionPresent}`);
  // # va siempre al final del filtro y abarca todos los niveles que siguen.
  // QoS 1: la máxima que acepta el backend; cada mensaje llega con la menor entre
  // esta y la publicada (la temperatura llega con QoS 0, los eventos con QoS 1)
  cliente.subscribe("campo/#", { qos: 1 }, (err, granted) => {
    if (err) return console.error("error al suscribirse:", err.message);
    granted?.forEach((g) => console.log(`suscripto a ${g.topic} con QoS ${g.qos}`));
  });
});

// 3. Guardar cada mensaje
cliente.on("message", (topic, payload, packet) => {
  // 3a. Separar el topic por niveles: campo/lote1/temp -> ["campo", "lote1", "temp"].
  //     Así el id sale del topic sin depender del largo de cada nivel
  const [, id, ...resto] = topic.split("/");
  const magnitud = resto.join("/");
  if (!id || !magnitud) return; // campo/ o campo/lote1 sin magnitud: nada que guardar
  // 3b. Los comandos (campo/<id>/cmd/...) son órdenes al dispositivo, no lecturas
  if (resto[0] === "cmd") return;

  const d = obtenerDispositivo(id);
  const fecha = new Date();

  // 3c. Presencia: solo interesa el último valor
  if (magnitud === "estado") {
    d.estado = { valor: payload.toString(), fecha, retenido: packet.retain };
    console.log(`${topic} = ${d.estado.valor}${packet.retain ? " (retenido)" : ""}`);
    return;
  }

  // 3d. Mediciones y eventos: al historial de su magnitud, con tope
  const historial = d.mediciones.get(magnitud) ?? [];
  historial.push({ fecha, valor: interpretar(payload) });
  if (historial.length > MAX_HISTORIAL) historial.shift();
  d.mediciones.set(magnitud, historial);
  console.log(`${topic} = ${payload.toString()}`);
});

// Errores de conexión o de protocolo; mqtt.js sigue reintentando la conexión
cliente.on("error", (e) => console.error("MQTT error:", e.message));

// ---------------------------------------------------------------------------
// API HTTP (Express 5)
// ---------------------------------------------------------------------------

const app = express();

// GET /dispositivos: todos los dispositivos conocidos, con su estado y magnitudes
app.get("/dispositivos", (_req: Request, res: Response) => {
  const lista = [...dispositivos].map(([id, d]) => ({
    id,
    estado: d.estado?.valor ?? "desconocido",
    magnitudes: [...d.mediciones.keys()],
  }));
  res.json(lista);
});

// GET /dispositivos/:id: estado y último valor de cada magnitud
app.get("/dispositivos/:id", (req: Request<{ id: string }>, res: Response) => {
  const d = dispositivos.get(req.params.id);
  if (!d) {
    res.status(404).json({ error: `dispositivo ${req.params.id} no encontrado` });
    return;
  }
  const ultimos = Object.fromEntries([...d.mediciones].map(([m, h]) => [m, h.at(-1)]));
  res.json({ id: req.params.id, estado: d.estado ?? null, ultimos });
});

// GET /dispositivos/:id/:magnitud: historial de una magnitud (del más viejo al más nuevo)
app.get("/dispositivos/:id/:magnitud", (req: Request<{ id: string; magnitud: string }>, res: Response) => {
  const historial = dispositivos.get(req.params.id)?.mediciones.get(req.params.magnitud);
  if (!historial) {
    res.status(404).json({ error: `sin datos de ${req.params.magnitud} para ${req.params.id}` });
    return;
  }
  res.json(historial);
});

// GET /dispositivos/:id/:magnitud/ultimo: último valor de una magnitud
app.get("/dispositivos/:id/:magnitud/ultimo", (req: Request<{ id: string; magnitud: string }>, res: Response) => {
  const historial = dispositivos.get(req.params.id)?.mediciones.get(req.params.magnitud);
  if (!historial) {
    res.status(404).json({ error: `sin datos de ${req.params.magnitud} para ${req.params.id}` });
    return;
  }
  res.json(historial.at(-1));
});

// 4. Atender HTTP
app.listen(PUERTO, () => console.log(`API HTTP en http://localhost:${PUERTO}/dispositivos`));
