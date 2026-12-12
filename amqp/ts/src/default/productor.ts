// Exchange por defecto ("") (diapositiva "Tipos de exchange"): productor.
// Es un exchange direct sin nombre que existe siempre: si la routing key es el
// nombre de una cola, el mensaje va a esa cola.
// No admite bindings a mano: bindQueue(cola, "", ...) da ACCESS_REFUSED.
//
// Uso: npm run default:productor   (con npm run default:consumidor corriendo)
//
// Esperado:
//   publica "abrir válvula" en el exchange "" con routing key comandos.riego
//   publica "cerrar válvula" con sendToQueue("comandos.riego")
//   publica "nadie lo recibe" con routing key cola-que-no-existe
// El consumidor recibe los dos primeros; el tercero se descarta sin error.
//
// En Wireshark (filtro amqp): sendToQueue también es un Basic.Publish con exchange "".
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();

// 3. Publicar en el exchange "" con routing key = nombre de la cola
canal.publish("", "comandos.riego", Buffer.from("abrir válvula"));
console.log('publica "abrir válvula" en el exchange "" con routing key comandos.riego');

// sendToQueue es solo un atajo: hace lo mismo que publish("", cola, ...)
canal.sendToQueue("comandos.riego", Buffer.from("cerrar válvula"));
console.log('publica "cerrar válvula" con sendToQueue("comandos.riego")');

// Ninguna cola se llama así: el exchange no tiene a dónde copiarlo y lo descarta
canal.publish("", "cola-que-no-existe", Buffer.from("nadie lo recibe"));
console.log('publica "nadie lo recibe" con routing key cola-que-no-existe');

// 4. Cerrar el canal y la conexión
await canal.close();
await conexion.close();
