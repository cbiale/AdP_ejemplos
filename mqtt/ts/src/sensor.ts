// Sensor simulado (diapositivas "Última voluntad y testamento", "Mensajes retenidos",
// "Persistencia de sesión y encolamiento", "Calidad de servicio" y "Salto de versión a MQTT 5").
//   - Presencia: publica "online" retenido al conectar y deja un Will (LWT) "offline"
//     retenido, que el broker publica por él si se cae sin DISCONNECT.
//   - Telemetría cada 1 s con QoS 0 y un evento cada 5 s con QoS 1.
//   - Propiedades de MQTT 5: Message Expiry, Content Type y User Properties.
//
// Uso: npm run sensor                 (con npm run monitor en otra terminal)
//      SENSOR_ID=lote2 npm run sensor (un segundo sensor, otro lote)
//
// Esperado:
//   conectado; sessionPresent=false     <- true si se reconecta antes de 1 h (sesión guardada)
//   evento 5 confirmado (PUBACK)        <- uno cada 5 s; la temperatura (QoS 0) no se confirma
//
// Para probar la presencia (ver el README):
//   kill -9 <pid>  -> a los 10 s (Will Delay) el monitor recibe "offline": lo publicó el broker
//   Ctrl+C         -> el monitor recibe "offline" en el acto: lo publicó el sensor
//
// En Wireshark (filtro mqtt): el CONNECT lleva el Will (topic, payload, QoS, retain) y
// las propiedades; cada evento es PUBLISH + PUBACK con el mismo Packet Identifier.
import mqtt from "mqtt";
import { MQTT_URL } from "./config.js";

// Identificador del lote: va en el topic (recomendación de la diapositiva "Topics":
// incluir el ID del cliente) y en el clientId
const id = process.env.SENSOR_ID ?? "lote1";
const base = `campo/${id}`;

// 1. Conectarse al broker. Todo lo que sigue viaja en el paquete CONNECT
const client = mqtt.connect(MQTT_URL, {
  protocolVersion: 5, // MQTT 5 (por defecto mqtt.js usa 3.1.1)
  // Client ID estable: el broker guarda la sesión asociada a este ID. Si cambiara en
  // cada conexión (mqtt.js genera uno al azar si no se indica), no habría sesión que recuperar
  clientId: `sensor-${id}`,
  // Clean Start = 0: retomar la sesión anterior si existe (en 3.1.1, cleanSession = false)
  clean: false,
  // Keep Alive: máximo de segundos sin enviar paquetes. Sin nada que publicar, el
  // cliente manda PINGREQ; si el broker no oye nada en 1,5 × 30 s, da la conexión por
  // caída y publica el Will
  keepalive: 30,
  // Session Expiry Interval (MQTT 5): el broker guarda la sesión (suscripciones y
  // mensajes QoS 1 y 2 pendientes) 1 h después de la desconexión. En 3.1.1 no hay
  // límite estándar
  properties: { sessionExpiryInterval: 3600 },
  // Will (LWT): el broker lo publica si el cliente se cae SIN enviar DISCONNECT
  // (corte de red, kill -9, keep alive vencido)
  will: {
    topic: `${base}/estado`,
    payload: Buffer.from("offline"),
    qos: 1,       // que el "offline" no se pierda
    retain: true, // que lo vea también quien se suscriba después
    // Will Delay Interval (MQTT 5): el broker espera 10 s antes de publicarlo; si el
    // cliente se reconecta antes, no lo publica. Evita falsas alarmas por cortes breves
    properties: { willDelayInterval: 10 },
  },
});

// 2. CONNACK recibido. sessionPresent indica si el broker tenía una sesión guardada
//    para este Client ID. "connect" se repite en cada reconexión (mqtt.js reconecta solo)
client.on("connect", (connack) => {
  console.log(`conectado; sessionPresent=${connack.sessionPresent}`);
  // 3. Presencia: "online" retenido. Pisa el "offline" que haya dejado el Will, y
  //    cualquier suscriptor nuevo lo recibe al instante, sin esperar otra publicación
  client.publish(`${base}/estado`, "online", { qos: 1, retain: true });
});

// 4. Publicar periódicamente
let n = 0;
const timer = setInterval(() => {
  const temp = (20 + Math.random() * 5).toFixed(1);

  // 4a. Telemetría frecuente con QoS 0 ("a lo sumo una vez"): perder una muestra no
  //     importa porque llega otra al segundo y lo relevante es el último valor
  client.publish(`${base}/temp`, temp, {
    qos: 0,
    properties: {
      // Message Expiry Interval: si el broker la tiene encolada más de 60 s (para un
      // suscriptor desconectado con sesión persistente), la descarta: ya no sirve
      messageExpiryInterval: 60,
      // Content Type: describe el payload para el receptor (MQTT no lo interpreta)
      contentType: "text/plain",
    },
  });

  // 4b. Cada 5 muestras, un evento con QoS 1 ("al menos una vez"): el suscriptor debe
  //     recibir todos. El cliente lo guarda hasta el PUBACK y, si no llega, lo reenvía
  //     con DUP = 1 (por eso puede haber duplicados)
  if (++n % 5 === 0) {
    const evento = JSON.stringify({ tipo: "resumen", n, temp: Number(temp), ts: Date.now() });
    client.publish(`${base}/eventos`, evento, {
      qos: 1,
      properties: {
        contentType: "application/json",
        // User Properties: metadatos propios, sin tocar el payload
        userProperties: { firmware: "1.2.0", unidad: "C" },
      },
    // Con QoS 1, mqtt.js llama a esta función cuando llega el PUBACK del broker
    }, (err) => console.log(err ? `error: ${err.message}` : `evento ${n} confirmado (PUBACK)`));
  }
}, 1000);

// Errores de conexión o de protocolo (por ejemplo, el broker no está levantado)
client.on("error", (e) => console.error("error:", e.message));

// 5. Ctrl+C: el cliente envía DISCONNECT, una desconexión ordenada, y con ella el
//    broker DESCARTA el Will. Por eso publicamos "offline" a mano antes de salir
process.on("SIGINT", () => {
  clearInterval(timer);
  client.publish(`${base}/estado`, "offline", { qos: 1, retain: true }, () => client.end());
});
