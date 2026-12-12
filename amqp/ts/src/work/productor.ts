// Cola de trabajo (diapositiva "Patrones: colas de trabajo y RPC"): productor. Encola
// 8 tareas (la 5 es "mala") y termina.
// Si todavía no hay trabajadores, las tareas esperan en la cola.
//
// Uso: npm run work:productor   (con los trabajadores de work/trabajador.ts, antes o después)
//
// Esperado: encola "tarea 1" ... "tarea 8". Con los dos trabajadores levantados, el
// rápido hace más tareas que el lento, y la tarea 5 se rechaza.
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const cola = "tareas";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar la cola
await canal.assertQueue(cola, { durable: true });

// 4. Encolar las tareas. sendToQueue publica en el exchange por defecto con la cola como routing key
for (let i = 1; i <= 8; i++) {
  let tarea = `tarea ${i}`;
  if (i === 5) {
    tarea = `tarea ${i} mala`;
  }
  // persistent: la tarea sobrevive a un reinicio del broker
  canal.sendToQueue(cola, Buffer.from(tarea), { persistent: true });
  console.log(`encola "${tarea}"`);
}

// 5. Cerrar el canal y la conexión
await canal.close();
await conexion.close();
