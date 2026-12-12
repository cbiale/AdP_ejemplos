// AMQP 1.0 entre pares, SIN broker: receptor (rhea) (diapositiva "Control de flujo
// por crédito").
// AMQP 1.0 es simétrico: cualquier programa puede aceptar conexiones y enlaces.
// Este escucha en tcp/5673 (el 5672 queda para RabbitMQ) y da crédito de a 2
// mensajes. Simula un receptor lento: repone el crédito 2 s después de cada tanda,
// y mientras tanto el emisor no puede enviar.
//
// Uso: npm run pares:receptor   (y en otra terminal: npm run pares:emisor)
//
// Esperado:
//   receptor escuchando en tcp/5673
//   enlace abierto por emisor; doy crédito 2
//   recibe lectura 1  {"n":1}
//   recibe lectura 2  {"n":2}
//     sin crédito; repongo 2 en 2 s
//   ...
import rhea, { type EventContext } from "rhea";
import { PARES_PUERTO } from "../config.js";

const CREDITO = 2; // como en la diapositiva "Control de flujo por crédito"
let recibidosEnTanda = 0;

// 1. Crear el contenedor y escuchar conexiones, como un servidor.
//    credit_window: 0 -> el crédito lo damos a mano (si no, rhea lo repone solo)
//    autoaccept: false -> cada entrega la aceptamos a mano
const contenedor = rhea.create_container({ id: "receptor", credit_window: 0, autoaccept: false });
contenedor.listen({ port: PARES_PUERTO, host: "0.0.0.0" });
console.log(`receptor escuchando en tcp/${PARES_PUERTO}`);

// 2. El emisor abrió un enlace hacia nosotros: dar el crédito inicial (frame flow)
contenedor.on("receiver_open", (contexto: EventContext) => {
  if (contexto.receiver === undefined) return;
  console.log(`enlace abierto por ${contexto.connection.container_id}; doy crédito ${CREDITO}`);
  recibidosEnTanda = 0;
  contexto.receiver.add_credit(CREDITO);
});

// 3. Cada mensaje consume una unidad de crédito
contenedor.on("message", (contexto: EventContext) => {
  if (contexto.message === undefined || contexto.delivery === undefined || contexto.receiver === undefined) return;
  const enlace = contexto.receiver;
  console.log(`recibe ${contexto.message.body}  ${JSON.stringify(contexto.message.application_properties)}`);
  // 4. Aceptar la entrega (frame disposition: accepted)
  contexto.delivery.accept();

  // 5. Sin crédito: reponerlo 2 s después
  recibidosEnTanda++;
  if (recibidosEnTanda === CREDITO) {
    recibidosEnTanda = 0;
    console.log(`  sin crédito; repongo ${CREDITO} en 2 s`);
    setTimeout(() => enlace.add_credit(CREDITO), 2000);
  }
});

contenedor.on("disconnected", () => console.log("el emisor se desconectó"));
