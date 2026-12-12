// Cola de trabajo (diapositivas "Patrones: colas de trabajo y RPC" y "Colas y
// consumidores"): trabajador.
// Varios trabajadores consumen la MISMA cola y compiten: cada tarea la hace uno solo.
//
// Uso: dos terminales, antes o después del productor:
//   npm run work:trabajador -- rapido 100     (tarda 100 ms por tarea)
//   npm run work:trabajador -- lento 400      (tarda 400 ms por tarea)
//
// Esperado (después de npm run work:productor; el reparto exacto varía):
//   rapido terminó "tarea 2"
//   rapido terminó "tarea 3"
//   rapido rechaza "tarea 5 mala"
//   ...                                  <- el rápido hace 6 tareas
//   lento terminó "tarea 1"
//   lento terminó "tarea 7"              <- el lento, 2
import amqp from "amqplib";
import { AMQP_URL, sleep } from "../config.js";

const cola = "tareas";
const nombre = process.argv[2] ?? "trabajador";
const demoraMs = Number(process.argv[3] ?? 200);

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar la cola (la misma que usa el productor)
await canal.assertQueue(cola, { durable: true });
// 4. prefetch(1): el broker le da a este trabajador como máximo 1 tarea sin ack.
//    Sin esto, el lento recibiría la mitad de las tareas aunque tarde más.
await canal.prefetch(1);

// 5. Consumir con ack manual (noAck: false)
await canal.consume(cola, async (mensaje) => {
  if (mensaje === null) return;
  const tarea = mensaje.content.toString();

  if (tarea.includes("mala")) {
    // 6a. nack sin reencolar (requeue = false): el broker la descarta
    //     (si la cola tuviera una dead letter exchange, iría ahí)
    console.log(`${nombre} rechaza "${tarea}"`);
    canal.nack(mensaje, false, false);
    return;
  }

  await sleep(demoraMs); // simula el trabajo
  console.log(`${nombre} terminó "${tarea}"`);
  // 6b. ack: recién ahora el broker la borra y le manda la siguiente
  canal.ack(mensaje);
}, { noAck: false });
console.log(`${nombre} esperando tareas en ${cola} (Ctrl+C para salir)`);
