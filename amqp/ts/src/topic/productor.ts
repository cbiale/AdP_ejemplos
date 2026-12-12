// Topic exchange (diapositiva "Ruteo con un topic exchange"): productor. Publica tres
// lecturas y termina.
//
// Uso: npm run topic:productor   (con las tres colas de topic/consumidor.ts levantadas)
//
// Esperado (con las tres colas levantadas):
//   planta1.linea2.temp      -> temperaturas y auditoria.planta1 (es el caso de la diapositiva)
//   planta1.linea3.vibracion -> mantenimiento y auditoria.planta1
//   planta2.linea1.temp      -> ninguna: no coincide ningún patrón y se descarta
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "telemetria";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar el exchange
await canal.assertExchange(exchange, "topic", { durable: true });

// 4. Publicar. persistent: el mensaje se guarda en disco si la cola es durable
canal.publish(exchange, "planta1.linea2.temp", Buffer.from("23.1"), { persistent: true });
console.log("publica planta1.linea2.temp = 23.1");

canal.publish(exchange, "planta1.linea3.vibracion", Buffer.from("0.8"), { persistent: true });
console.log("publica planta1.linea3.vibracion = 0.8");

canal.publish(exchange, "planta2.linea1.temp", Buffer.from("24.0"), { persistent: true });
console.log("publica planta2.linea1.temp = 24.0");

// 5. Cerrar el canal y la conexión
await canal.close();
await conexion.close();
