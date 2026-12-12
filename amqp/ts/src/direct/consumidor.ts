// Direct exchange (diapositiva "Ejemplo: direct exchange"): consumidor.
// La cola recibe el mensaje si la routing key es IGUAL a alguna de sus binding keys.
//
// Uso: una terminal por cola, antes de correr el productor:
//   npm run direct:consumidor -- guardia
//   npm run direct:consumidor -- registro
//   npm run direct:consumidor -- tablero
//
// Esperado (después de npm run direct:productor), en registro:
//   [registro] ligada a alarmas con critica y leve; esperando mensajes (Ctrl+C para salir)
//   [registro] recibe "sobretemperatura" (routing key critica)
//   [registro] recibe "batería baja" (routing key leve)
// guardia recibe solo la crítica y tablero solo la leve.
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "alarmas";

// Las colas de la diapositiva y las binding keys de cada una
const colas: Record<string, string[]> = {
  guardia: ["critica"],
  registro: ["critica", "leve"], // una cola puede tener varios bindings
  tablero: ["leve"],
};

const cola = process.argv[2];
const bindingKeys = colas[cola];
if (bindingKeys === undefined) {
  console.log("uso: npm run direct:consumidor -- guardia | registro | tablero");
  process.exit(1);
}

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal: las operaciones AMQP viajan por canales dentro de la conexión
const canal = await conexion.createChannel();
// 3. Declarar el exchange (si ya existe con el mismo tipo, no pasa nada)
await canal.assertExchange(exchange, "direct", { durable: true });
// 4. Declarar la cola. durable: sobrevive a un reinicio del broker
await canal.assertQueue(cola, { durable: true });
// 5. Ligar la cola al exchange, una vez por cada binding key
for (const bindingKey of bindingKeys) {
  await canal.bindQueue(cola, exchange, bindingKey);
}

// 6. Consumir: el broker empuja cada mensaje de la cola a esta función
await canal.consume(cola, (mensaje) => {
  if (mensaje === null) return; // el broker canceló el consumo
  console.log(`[${cola}] recibe "${mensaje.content}" (routing key ${mensaje.fields.routingKey})`);
  // 7. Confirmar (ack): el broker ya puede borrar el mensaje de la cola
  canal.ack(mensaje);
});
console.log(`[${cola}] ligada a ${exchange} con ${bindingKeys.join(" y ")}; esperando mensajes (Ctrl+C para salir)`);
