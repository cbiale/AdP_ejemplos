// AMQP 1.0 contra RabbitMQ: receptor (rhea) (diapositivas "Conexión, sesiones y
// enlaces" y "Liquidación y resultados").
// Lee la cola temperaturas y acepta cada entrega. Los mensajes están guardados en
// el broker: este programa puede arrancar antes o después del emisor.
//
// El crédito lo maneja rhea solo (repone una ventana de 100). El control de
// crédito a mano se muestra en pares/receptor.ts: con RabbitMQ 4 y rhea 3.0
// no funciona bien (rhea no toma el initial-delivery-count que manda RabbitMQ).
//
// Uso: npm run amqp10:receptor   (la cola la crea npm run topic:consumidor -- temperaturas)
//
// Esperado:
//   receptor listo en /queues/temperaturas (Ctrl+C para salir)
//   recibe lectura 1  {"n":1}
//   ...
//   recibe lectura 7  {"n":7}
import rhea, { type EventContext } from "rhea";
import { AMQP10_HOST } from "../config.js";

const direccion = "/queues/temperaturas"; // RabbitMQ 4: /queues/<nombre de la cola>

// 1. Conectarse a RabbitMQ: usuario, clave y vhost ("vhost:/")
const contenedor = rhea.create_container({ id: "receptor" });
const conexion = contenedor.connect({
  host: AMQP10_HOST, port: 5672,
  username: "guest", password: "guest", hostname: "vhost:/",
});

// 2. Abrir un enlace de recepción (receiver) desde la dirección.
//    autoaccept: false -> cada entrega la aceptamos a mano
const receptor = conexion.open_receiver({ source: { address: direccion }, autoaccept: false });

receptor.on("receiver_open", () => {
  console.log(`receptor listo en ${direccion} (Ctrl+C para salir)`);
});

// 3. Recibir cada mensaje
receptor.on("message", (contexto: EventContext) => {
  if (contexto.message === undefined || contexto.delivery === undefined) return;
  console.log(`recibe ${contexto.message.body}  ${JSON.stringify(contexto.message.application_properties)}`);
  // 4. Aceptar la entrega (frame disposition: accepted): el broker la borra de la cola
  contexto.delivery.accept();
});
