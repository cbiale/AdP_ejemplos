// Fanout exchange (diapositiva "Ejemplo: fanout exchange"): productor. Publica una
// configuración y termina.
//
// Uso: npm run fanout:productor   (con las tres colas de fanout/consumidor.ts levantadas)
//
// Esperado: gateway1, gateway2 y dashboard reciben una copia cada una,
// aunque la routing key sea cualquier cosa.
// Sumar un consumidor es crear una cola y ligarla: el productor no cambia.
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "config";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar el exchange
await canal.assertExchange(exchange, "fanout", { durable: true });

// 4. Publicar. La routing key se ignora: podría ir vacía
canal.publish(exchange, "cualquiera", Buffer.from('{"periodo":30}'));
console.log('publica {"periodo":30} con routing key cualquiera');

// 5. Cerrar el canal y la conexión
await canal.close();
await conexion.close();
