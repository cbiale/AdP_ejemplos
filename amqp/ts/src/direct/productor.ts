// Direct exchange (diapositiva "Ejemplo: direct exchange"): productor. Publica con
// tres routing keys y termina.
// El productor solo conoce el exchange: no sabe qué colas hay ni cuántas.
//
// Uso: npm run direct:productor   (con las tres colas de direct/consumidor.ts levantadas)
//
// Esperado (con las tres colas levantadas):
//   critica -> guardia y registro
//   leve    -> registro y tablero
//   info    -> ninguna: no hay binding con esa clave y el mensaje se descarta
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "alarmas";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar el exchange (igual que el consumidor: no importa quién arranque primero)
await canal.assertExchange(exchange, "direct", { durable: true });

// 4. Publicar: exchange + routing key + contenido
canal.publish(exchange, "critica", Buffer.from("sobretemperatura"));
console.log('publica "sobretemperatura" con routing key critica');

canal.publish(exchange, "leve", Buffer.from("batería baja"));
console.log('publica "batería baja" con routing key leve');

canal.publish(exchange, "info", Buffer.from("reinicio"));
console.log('publica "reinicio" con routing key info');

// 5. Cerrar el canal y la conexión
await canal.close();
await conexion.close();
