// Headers exchange (diapositiva "Ejemplo: headers exchange"): consumidor.
// Rutea por los headers del mensaje, no por la routing key. En el binding:
//   x-match = all: tienen que coincidir todos los pares
//   x-match = any: alcanza con que coincida uno
//
// Uso: una terminal por cola, antes de correr el productor:
//   npm run headers:consumidor -- lote1
//   npm run headers:consumidor -- alertas
//   npm run headers:consumidor -- temp.o.lote2
//
// Esperado (después de npm run headers:productor), en temp.o.lote2:
//   [temp.o.lote2] ligada a lecturas con {"x-match":"any","tipo":"temp","lote":2}; esperando mensajes (Ctrl+C para salir)
//   [temp.o.lote2] recibe "23.4" con headers {"lote":1,"tipo":"temp"}
//   [temp.o.lote2] recibe "61" con headers {"lote":2,"tipo":"hum"}
// lote1 recibe solo "23.4" y alertas solo "61".
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "lecturas";

// Las colas de la diapositiva y los headers que pide cada una
// (temp.o.lote2 es la cola "Temperaturas" de la diapositiva)
const colas: Record<string, object> = {
  "lote1": { "x-match": "all", tipo: "temp", lote: 1 },
  "alertas": { "x-match": "any", lote: 2, alerta: "si" },
  "temp.o.lote2": { "x-match": "any", tipo: "temp", lote: 2 },
};

const cola = process.argv[2];
const headersPedidos = colas[cola];
if (headersPedidos === undefined) {
  console.log("uso: npm run headers:consumidor -- lote1 | alertas | temp.o.lote2");
  process.exit(1);
}

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar el exchange de tipo headers
await canal.assertExchange(exchange, "headers", { durable: true });
// 4. Declarar la cola
await canal.assertQueue(cola, { durable: true });
// 5. Ligar la cola al exchange: la binding key va vacía y los headers van como argumentos
await canal.bindQueue(cola, exchange, "", headersPedidos);

// 6. Consumir
await canal.consume(cola, (mensaje) => {
  if (mensaje === null) return;
  console.log(`[${cola}] recibe "${mensaje.content}" con headers ${JSON.stringify(mensaje.properties.headers)}`);
  // 7. Confirmar (ack)
  canal.ack(mensaje);
});
console.log(`[${cola}] ligada a ${exchange} con ${JSON.stringify(headersPedidos)}; esperando mensajes (Ctrl+C para salir)`);
