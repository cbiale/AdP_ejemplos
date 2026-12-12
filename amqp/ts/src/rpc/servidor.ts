// RPC sobre AMQP (diapositiva "Patrones: colas de trabajo y RPC"): servidor.
// Atiende pedidos de la cola rpc.calibrar y responde a la cola que indica el
// pedido en reply_to, con el mismo correlation_id.
//
// Uso: npm run rpc:servidor     (y en otra terminal: npm run rpc:cliente -- 23.5)
//
// Esperado:
//   servidor RPC esperando pedidos en rpc.calibrar (Ctrl+C para salir)
//   pedido: calibrar 23.5 -> 23.67
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const cola = "rpc.calibrar";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar la cola de pedidos
await canal.assertQueue(cola, { durable: false });

// 4. Atender cada pedido
await canal.consume(cola, (pedido) => {
  if (pedido === null) return;

  const lectura = Number(pedido.content.toString());
  const calibrada = Number((lectura * 1.02 - 0.3).toFixed(2));
  console.log(`pedido: calibrar ${lectura} -> ${calibrada}`);

  // 5. Responder a la cola de reply_to, copiando el correlation_id del pedido
  canal.sendToQueue(pedido.properties.replyTo, Buffer.from(String(calibrada)), {
    correlationId: pedido.properties.correlationId,
  });
  // 6. Confirmar el pedido
  canal.ack(pedido);
});
console.log(`servidor RPC esperando pedidos en ${cola} (Ctrl+C para salir)`);
