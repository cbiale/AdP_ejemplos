// Request/response sobre MQTT 5 (diapositiva "Salto de versión a MQTT 5").
// MQTT es publicación/suscripción: no hay "respuesta" como en HTTP o CoAP. MQTT 5
// agrega dos propiedades al PUBLISH para armarla:
//   Response Topic:   en qué topic quiere la respuesta quien pregunta
//   Correlation Data: identificador del pedido, para reconocer SU respuesta
// Es el mismo problema que resuelven el correlation_id de AMQP (amqp/ts/src/rpc/)
// y el Token de CoAP.
//
// Un mismo archivo levanta los dos roles, cada uno con su propia conexión al broker:
//   dispositivo  atiende campo/lote1/cmd/leer y responde
//   backend      pregunta y espera la respuesta (con timeout)
//
// Uso: npm run rr
//
// Esperado:
//   respuesta: {"pedido":"temp","temp":22.4}
//
// En Wireshark (filtro mqtt): el PUBLISH del pedido lleva Response Topic y Correlation
// Data; el de la respuesta va a backend/respuestas con la misma Correlation Data.
import mqtt from "mqtt";
import { randomUUID } from "node:crypto";
import { MQTT_URL } from "./config.js";

// Topic donde el dispositivo recibe los comandos de lectura
const CMD = "campo/lote1/cmd/leer";

// ---------------------------------------------------------------------------
// Dispositivo: atiende comandos y responde al Response Topic que pide el cliente
// ---------------------------------------------------------------------------

// 1. Conectarse con MQTT 5 (las propiedades de request/response no existen en 3.1.1)
const dispositivo = mqtt.connect(MQTT_URL, { protocolVersion: 5, clientId: "disp-lote1" });
// 2. Suscribirse al topic de comandos
dispositivo.on("connect", () => dispositivo.subscribe(CMD, { qos: 1 }));
// 3. Atender cada pedido
dispositivo.on("message", (_t, payload, packet) => {
  // El pedido dice dónde quiere la respuesta; sin Response Topic no hay a quién contestar
  const resp = packet.properties?.responseTopic;
  if (!resp) return;
  const valor = { pedido: payload.toString(), temp: 22.4 };
  // 4. Responder en ese topic, devolviendo la MISMA Correlation Data sin interpretarla:
  //    para el dispositivo es opaca, solo la copia
  dispositivo.publish(resp, JSON.stringify(valor), {
    qos: 1,
    properties: { correlationData: packet.properties?.correlationData },
  });
});

// ---------------------------------------------------------------------------
// Backend: publica el pedido y espera la respuesta con la misma correlación
// ---------------------------------------------------------------------------

// 1. Conectarse con MQTT 5
const backend = mqtt.connect(MQTT_URL, { protocolVersion: 5, clientId: "backend-rr" });
// Topic donde el backend recibe TODAS sus respuestas
const RESP = "backend/respuestas";
// Pedidos sin responder: correlación -> función que resuelve la promesa de pedir()
const pendientes = new Map<string, (v: string) => void>();

// 2. Cada respuesta se asocia a su pedido por la Correlation Data. Si no corresponde a
//    un pedido pendiente (llegó tarde, después del timeout, o es de otro), se ignora
backend.on("message", (_t, payload, packet) => {
  const corr = packet.properties?.correlationData?.toString();
  if (corr && pendientes.has(corr)) {
    pendientes.get(corr)!(payload.toString());
    pendientes.delete(corr);
  }
});

/**
 * Envía un pedido al dispositivo y devuelve una promesa con la respuesta.
 *
 * MQTT trabaja con eventos ("message"); pedir() los envuelve en una promesa para que
 * el pedido se lea como una llamada:
 *   const r = await pedir("temp");
 *
 * - que: el payload del pedido (qué se quiere leer).
 * - timeoutMs: cuánto esperar la respuesta. MQTT no avisa si nadie atiende el topic:
 *   sin dispositivo, el broker descarta el pedido y la única forma de saberlo es
 *   no recibir respuesta a tiempo.
 *
 * Resuelve con el payload de la respuesta (texto) o rechaza con "timeout".
 */
function pedir(que: string, timeoutMs = 3000): Promise<string> {
  // Correlation Data: un identificador único por pedido
  const corr = randomUUID();
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { pendientes.delete(corr); reject(new Error("timeout")); }, timeoutMs);
    pendientes.set(corr, (v) => { clearTimeout(t); resolve(v); });
    // 4. Publicar el pedido con Response Topic y Correlation Data
    backend.publish(CMD, que, {
      qos: 1,
      properties: { responseTopic: RESP, correlationData: Buffer.from(corr) },
    });
  });
}

backend.on("connect", async () => {
  // 3. Suscribirse a las respuestas ANTES de preguntar: si no, la respuesta podría
  //    llegar antes que la suscripción y el broker la descartaría
  await backend.subscribeAsync(RESP, { qos: 1 });
  await new Promise((r) => setTimeout(r, 300)); // espera a que el dispositivo se suscriba
  // 5. Preguntar y esperar la respuesta
  console.log("respuesta:", await pedir("temp"));
  // 6. Cerrar las dos conexiones
  backend.end(); dispositivo.end();
});
