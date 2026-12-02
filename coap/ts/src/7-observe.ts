// 7. Observe (RFC 7641): GET con Observe = 0 y notificaciones durante 10 s.
import dgram from "node:dgram";
import coap, { type ObserveReadStream } from "coap";
import { pedir } from "./comun.js";

// Agente con su propio socket UDP, por cómo cancela node-coap 1.6:
// obs.close() solo deja de entregarnos datos, no le avisa nada al servidor.
// Con el agente por defecto, al cerrar se queda sin pedidos y cierra su socket:
// la próxima notificación llega a un puerto cerrado, nadie contesta y el servidor
// sigue notificando para siempre. Con un socket propio el agente sigue escuchando
// y contesta esa notificación con un RST, que da de baja la observación.
// (obs.close(true), que debería mandar la baja explícita, falla en esta versión.)
const agent = new coap.Agent({ socket: dgram.createSocket("udp4") });

const obs = (await pedir({ pathname: "/sensores/temp", observe: true, agent })) as ObserveReadStream;
obs.on("data", (d: Buffer) => console.log(`notificación (Observe=${obs.headers["Observe"]}): ${d}`));

setTimeout(() => {
  // Dejamos de escuchar: la próxima notificación recibe un RST y el servidor nos da de baja
  obs.close();
  console.log("observación cancelada");
  // Esperamos 3 s: el servidor notifica cada 2 s, así sale el RST antes de terminar
  setTimeout(() => process.exit(0), 3000);
}, 10_000);
