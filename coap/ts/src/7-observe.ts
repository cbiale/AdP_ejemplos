// 7. Observe (RFC 7641) (diapositiva "Observe (RFC 7641)"): GET con Observe = 0 y
// notificaciones durante 10 s.
// El cliente se registra una vez y el servidor le manda una notificación con cada
// cambio, con un número de secuencia en la opción Observe y el mismo Token del
// registro. Es lo más parecido a una suscripción de MQTT, pero sin broker: el
// servidor guarda la lista de observadores.
//
// Uso: npm run servidor (en otra terminal) y después npm run observe
//      COAP_HOST=<ip del ESP32> npm run observe   (contra esp-idf/coap_server)
//
// Esperado (el servidor TypeScript cambia la temperatura cada 2 s):
//   notificación (Observe=1): {"temp":22.1}
//   notificación (Observe=2): {"temp":22}
//   ...
//   observación cancelada
//
// En Wireshark (filtro coap): todas las notificaciones llevan el Token del GET inicial;
// después de cancelar, la siguiente notificación recibe un RST y el servidor deja de
// notificar.
import dgram from "node:dgram";
import coap, { type ObserveReadStream } from "coap";
import { pedir } from "./comun.js";

// 1. Agente con su propio socket UDP, por cómo cancela node-coap 1.6:
// obs.close() solo deja de entregarnos datos, no le avisa nada al servidor.
// Con el agente por defecto, al cerrar se queda sin pedidos y cierra su socket:
// la próxima notificación llega a un puerto cerrado, nadie contesta y el servidor
// sigue notificando para siempre. Con un socket propio el agente sigue escuchando
// y contesta esa notificación con un RST, que da de baja la observación.
// (obs.close(true), que debería mandar la baja explícita, falla en esta versión.)
const agent = new coap.Agent({ socket: dgram.createSocket("udp4") });

// 2. Registrarse: GET con Observe = 0. pedir devuelve un stream que emite "data"
//    con cada notificación
const obs = (await pedir({ pathname: "/sensores/temp", observe: true, agent })) as ObserveReadStream;
obs.on("data", (d: Buffer) => console.log(`notificación (Observe=${obs.headers["Observe"]}): ${d}`));

// 3. A los 10 s, cancelar
setTimeout(() => {
  // Dejamos de escuchar: la próxima notificación recibe un RST y el servidor nos da de baja
  obs.close();
  console.log("observación cancelada");
  // Esperamos 3 s: el servidor notifica cada 2 s, así sale el RST antes de terminar
  setTimeout(() => process.exit(0), 3000);
}, 10_000);
