// Topic exchange (diapositiva "Ruteo con un topic exchange"): consumidor.
// La routing key tiene palabras separadas por punto (planta.línea.magnitud) y la
// binding key es un patrón: * reemplaza exactamente una palabra y # cero o más.
//
// Uso: una terminal por cola, antes de correr el productor:
//   npm run topic:consumidor -- temperaturas
//   npm run topic:consumidor -- auditoria.planta1
//   npm run topic:consumidor -- mantenimiento
//
// Esperado (después de npm run topic:productor), en auditoria.planta1:
//   [auditoria.planta1] ligada a telemetria con planta1.#; esperando mensajes (Ctrl+C para salir)
//   [auditoria.planta1] recibe planta1.linea2.temp = 23.1
//   [auditoria.planta1] recibe planta1.linea3.vibracion = 0.8
// temperaturas recibe solo la primera y mantenimiento solo la vibración.
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "telemetria";

// Las colas de la diapositiva y el patrón de cada una
const colas: Record<string, string> = {
  "temperaturas": "planta1.*.temp",       // temperatura de cualquier línea de la planta 1
  "auditoria.planta1": "planta1.#",       // todo lo de la planta 1
  "mantenimiento": "*.*.vibracion",       // vibración de cualquier planta y línea
};

const cola = process.argv[2];
const bindingKey = colas[cola];
if (bindingKey === undefined) {
  console.log("uso: npm run topic:consumidor -- temperaturas | auditoria.planta1 | mantenimiento");
  process.exit(1);
}

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar el exchange de tipo topic
await canal.assertExchange(exchange, "topic", { durable: true });
// 4. Declarar la cola
await canal.assertQueue(cola, { durable: true });
// 5. Ligar la cola al exchange con el patrón
await canal.bindQueue(cola, exchange, bindingKey);

// 6. Consumir
await canal.consume(cola, (mensaje) => {
  if (mensaje === null) return;
  console.log(`[${cola}] recibe ${mensaje.fields.routingKey} = ${mensaje.content}`);
  // 7. Confirmar (ack)
  canal.ack(mensaje);
});
console.log(`[${cola}] ligada a ${exchange} con ${bindingKey}; esperando mensajes (Ctrl+C para salir)`);
