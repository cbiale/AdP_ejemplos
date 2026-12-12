// Headers exchange (diapositiva "Ejemplo: headers exchange"): productor. Publica dos
// lecturas con headers distintos y termina.
//
// Uso: npm run headers:productor   (con las tres colas de headers/consumidor.ts levantadas)
//
// Esperado (con las tres colas levantadas):
//   tipo=temp, lote=1 -> lote1 (all: coinciden los dos) y temp.o.lote2 (any: coincide tipo)
//                        alertas no: ni lote=2 ni alerta=si
//   tipo=hum,  lote=2 -> alertas y temp.o.lote2 (any: coincide lote)
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "lecturas";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar el exchange
await canal.assertExchange(exchange, "headers", { durable: true });

// 4. Publicar. La routing key no participa: va vacía. Lo que cuenta son los headers
canal.publish(exchange, "", Buffer.from("23.4"), { headers: { tipo: "temp", lote: 1 } });
console.log('publica "23.4" con headers tipo=temp, lote=1');

canal.publish(exchange, "", Buffer.from("61"), { headers: { tipo: "hum", lote: 2 } });
console.log('publica "61" con headers tipo=hum, lote=2');

// 5. Cerrar el canal y la conexión
await canal.close();
await conexion.close();
