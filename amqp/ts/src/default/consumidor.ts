// Exchange por defecto ("") (diapositiva "Tipos de exchange"): consumidor.
// Solo declara una cola: no declara exchange ni hace binding. El broker liga
// TODA cola al exchange por defecto, con el nombre de la cola como binding key.
//
// Uso: npm run default:consumidor        (y después, en otra terminal, npm run default:productor)
//
// Esperado:
//   [comandos.riego] esperando mensajes (Ctrl+C para salir)
//   [comandos.riego] recibe "abrir válvula" (exchange "", routing key comandos.riego)
//   [comandos.riego] recibe "cerrar válvula" (exchange "", routing key comandos.riego)
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const cola = "comandos.riego";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal: las operaciones AMQP viajan por canales dentro de la conexión
const canal = await conexion.createChannel();
// 3. Declarar la cola (si ya existe, no pasa nada). durable: sobrevive a un reinicio del broker
await canal.assertQueue(cola, { durable: true });

// 4. Consumir: el broker empuja cada mensaje de la cola a esta función
await canal.consume(cola, (mensaje) => {
  if (mensaje === null) return; // el broker canceló el consumo
  console.log(`[${cola}] recibe "${mensaje.content}" (exchange "${mensaje.fields.exchange}", routing key ${mensaje.fields.routingKey})`);
  // 5. Confirmar (ack): el broker ya puede borrar el mensaje de la cola
  canal.ack(mensaje);
});
console.log(`[${cola}] esperando mensajes (Ctrl+C para salir)`);
