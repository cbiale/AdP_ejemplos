// Fanout exchange (diapositiva "Ejemplo: fanout exchange"): consumidor.
// Toda cola ligada recibe una copia; la routing key no se mira.
//
// Uso: una terminal por cola, antes de correr el productor:
//   npm run fanout:consumidor -- gateway1
//   npm run fanout:consumidor -- gateway2
//   npm run fanout:consumidor -- dashboard
//
// Esperado (después de npm run fanout:productor), en cada una:
//   [gateway1] ligada a config; esperando mensajes (Ctrl+C para salir)
//   [gateway1] recibe "{"periodo":30}" (routing key cualquiera)
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "config";

// Las colas de la diapositiva
const colas = ["gateway1", "gateway2", "dashboard"];

const cola = process.argv[2];
if (!colas.includes(cola)) {
  console.log("uso: npm run fanout:consumidor -- gateway1 | gateway2 | dashboard");
  process.exit(1);
}

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar el exchange de tipo fanout
await canal.assertExchange(exchange, "fanout", { durable: true });
// 4. Declarar la cola
await canal.assertQueue(cola, { durable: true });
// 5. Ligar la cola al exchange. En fanout la binding key no importa: va vacía
await canal.bindQueue(cola, exchange, "");

// 6. Consumir
await canal.consume(cola, (mensaje) => {
  if (mensaje === null) return;
  console.log(`[${cola}] recibe "${mensaje.content}" (routing key ${mensaje.fields.routingKey})`);
  // 7. Confirmar (ack)
  canal.ack(mensaje);
});
console.log(`[${cola}] ligada a ${exchange}; esperando mensajes (Ctrl+C para salir)`);
