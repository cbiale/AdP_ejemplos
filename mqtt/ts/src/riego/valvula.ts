// QoS 2: válvula de riego (diapositivas "Calidad de servicio" y "Publicador y suscriptor
// con distintos QoS").
// Recibe órdenes "regar N" y suma los minutos. La orden NO es idempotente: si llega dos
// veces, riega el doble. Es el caso de "Cuándo usar QoS 2": un duplicado causa un error
// o un costo. Una orden idempotente ("on"/"off" del LED de sensor.ts) se arregla con QoS 1.
//
// Cada tramo tiene su propia QoS. Esta válvula elige la del tramo broker -> válvula al
// suscribirse; el broker entrega con la MENOR entre la publicada y la suscripta.
//
// Uso: npm run riego:valvula          (suscripta con QoS 2)
//      npm run riego:valvula -- 1     (suscripta con QoS 1, para ver el downgrade)
// y después, en otra terminal: npm run riego:operador
//
// Esperado con QoS 2 (el operador publica "regar 5" con QoS 2 y "regar 3" con QoS 1):
//   válvula <- PUBLISH id=1 qos=2      <- el broker entrega con QoS 2...
//   válvula -> PUBREC id=1             <- ...con el handshake de 4 paquetes
//   válvula <- PUBREL id=1
//   "regar 5" recibida con QoS 2 -> total 5 min   <- mqtt.js la entrega con el PUBREL
//   válvula -> PUBCOMP id=1
//   válvula <- PUBLISH id=2 qos=1      <- publicada con QoS 1: llega con QoS 1
//   "regar 3" recibida con QoS 1 -> total 8 min
//   válvula -> PUBACK id=2
// Con -- 1, "regar 5" llega con qos=1 (PUBLISH + PUBACK): se publicó con QoS 2, pero
// la válvula aceptó como máximo QoS 1.
//
// Los Packet Identifier de este lado los elige el broker: son independientes de los
// del operador (cada tramo es un intercambio aparte).
import mqtt from "mqtt";
import { MQTT_URL } from "../config.js";
import { TOPIC_RIEGO, mostrarPaquetes } from "./comun.js";

// QoS máxima que acepta la válvula: 2 por defecto, o la que se pase como argumento
const qos = Number(process.argv[2] ?? 2);
if (qos !== 0 && qos !== 1 && qos !== 2) {
  console.log("uso: npm run riego:valvula -- [0|1|2]");
  process.exit(1);
}

// Minutos de riego acumulados
let total = 0;

// 1. Conectarse al broker. Sesión no persistente: la orden solo le llega si la válvula
//    está conectada. En un caso real iría con sesión persistente (clean: false y Client
//    ID fijo), para que el broker le guarde las órdenes QoS 1 y 2 mientras está caída
const cliente = mqtt.connect(MQTT_URL, { protocolVersion: 5, clientId: "valvula-lote1" });
// 2. Mostrar los paquetes de entrega que van y vienen
mostrarPaquetes(cliente, "válvula");

// 3. Suscribirse con la QoS elegida
cliente.on("connect", () => {
  cliente.subscribe(TOPIC_RIEGO, { qos }, (err, granted) => {
    if (err) throw err;
    console.log(`suscripta a ${TOPIC_RIEGO} con QoS ${granted?.[0]?.qos}; esperando órdenes (Ctrl+C para salir)`);
  });
});

// 4. Ejecutar cada orden. Con QoS 2, mqtt.js guarda el PUBLISH (por su Packet
//    Identifier) y recién lo entrega a la aplicación al recibir el PUBREL: si antes el
//    broker reenvía el PUBLISH (DUP = 1), no hay una segunda entrega
cliente.on("message", (_topic, payload, packet) => {
  const orden = payload.toString();
  const minutos = Number(orden.match(/^regar (\d+)$/)?.[1]);
  if (!Number.isInteger(minutos)) return console.log(`orden "${orden}" no reconocida`);
  total += minutos;
  console.log(`"${orden}" recibida con QoS ${packet.qos} -> total ${total} min`);
});
