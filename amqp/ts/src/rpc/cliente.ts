// RPC sobre AMQP: cliente. Pide calibrar una lectura y espera la respuesta.
//   reply_to:       a qué cola quiere la respuesta
//   correlation_id: identificador del pedido, para reconocer SU respuesta
//
// Usa "Direct Reply-To" de RabbitMQ: la seudocola amq.rabbitmq.reply-to evita
// crear una cola de respuestas por cliente.
//
// Uso: npm run rpc:cliente -- 23.5      (con npm run rpc:servidor corriendo)
import amqp from "amqplib";
import { randomUUID } from "node:crypto";
import { AMQP_URL } from "../config.js";

const lectura = process.argv[2] ?? "23.5";
const correlationId = randomUUID();

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();

// 3. Escuchar las respuestas ANTES de enviar el pedido (Direct Reply-To lo exige).
//    noAck: true es obligatorio en amq.rabbitmq.reply-to
await canal.consume("amq.rabbitmq.reply-to", async (respuesta) => {
  if (respuesta === null) return;
  // Si fuera la respuesta de otro pedido, no es la nuestra
  if (respuesta.properties.correlationId !== correlationId) return;

  console.log(`respuesta: ${lectura} calibrada = ${respuesta.content}`);
  // 5. Ya tenemos la respuesta: cerrar
  await conexion.close();
}, { noAck: true });

// 4. Enviar el pedido a la cola del servidor
canal.sendToQueue("rpc.calibrar", Buffer.from(lectura), {
  replyTo: "amq.rabbitmq.reply-to",
  correlationId: correlationId,
});
console.log(`pedido enviado: calibrar ${lectura} (correlation_id ${correlationId})`);
