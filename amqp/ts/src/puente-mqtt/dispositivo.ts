// Un broker, tres protocolos (diapositiva "Un broker, tres protocolos"): el dispositivo.
// Cliente MQTT puro: publica en el plugin MQTT de RabbitMQ (puerto 1884) sin
// saber que del otro lado el backend consume por AMQP (backend.ts).
//   - campo/<lote>/temp le llega al backend como campo.<lote>.temp.
//   - campo/<lote>/hum también entra en amq.topic, pero no coincide con el
//     binding campo.*.temp: el backend no lo recibe.
//
// Uso: npm run puente:dispositivo -- lote1   (Ctrl+C para terminar)
//
// Esperado:
//   conectado por MQTT a mqtt://guest:guest@localhost:1884
//   publica campo/lote1/temp = 24.9
//   publica campo/lote1/hum = 66   (no coincide con campo.*.temp)
//   ...
//
// En Wireshark: filtro mqtt en el puerto 1884 no lo reconoce solo; usar
// "Decode As..." (TCP 1884 -> MQTT) y filtro amqp para el backend.
import mqtt from "mqtt";
import { MQTT_URL } from "../config.js";

const lote = process.argv[2] ?? "lote1";

// 1. Conectarse al broker por MQTT
const cliente = mqtt.connect(MQTT_URL, { clientId: `dispositivo-${lote}` });
cliente.on("connect", () => console.log(`conectado por MQTT a ${MQTT_URL}`));
cliente.on("error", (e) => console.error("error:", e.message));

// 2. Publicar una lectura por segundo
let n = 0;
const timer = setInterval(() => {
  n++;
  const temp = (20 + Math.random() * 5).toFixed(1);
  cliente.publish(`campo/${lote}/temp`, temp, { qos: 1 });
  console.log(`publica campo/${lote}/temp = ${temp}`);

  // Cada 3 lecturas, una humedad: el backend no la recibe
  if (n % 3 === 0) {
    const hum = (50 + Math.random() * 20).toFixed(0);
    cliente.publish(`campo/${lote}/hum`, hum, { qos: 1 });
    console.log(`publica campo/${lote}/hum = ${hum}   (no coincide con campo.*.temp)`);
  }
}, 1000);

// 3. Ctrl+C: desconectarse
process.on("SIGINT", () => {
  clearInterval(timer);
  cliente.end();
});
