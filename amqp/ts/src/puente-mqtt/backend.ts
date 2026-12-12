// Un broker, tres protocolos (diapositiva "Un broker, tres protocolos").
// Backend: un dispositivo publica por MQTT (dispositivo.ts) y este programa
// consume lo mismo por AMQP.
//   - El plugin MQTT de RabbitMQ publica cada mensaje MQTT en el exchange amq.topic.
//   - El tópico se convierte en routing key cambiando "/" por ".":
//     campo/lote1/temp llega como campo.lote1.temp.
// Para AMQP es un topic exchange más: no hay nada especial de MQTT en este código.
//
// Uso: npm run puente:backend   (y en otra terminal: npm run puente:dispositivo -- lote1)
//
// Esperado:
//   esperando mensajes MQTT (npm run puente:dispositivo -- lote1 en otra terminal)...
//   campo.lote1.temp = 24.9
//   campo.lote1.temp = 20.9            <- solo las temperaturas: la humedad no coincide
import amqp from "amqplib";
import { AMQP_URL } from "../config.js";

const exchange = "amq.topic";     // lo crea RabbitMQ; ahí publica el plugin MQTT
const cola = "backend.telemetria";
const bindingKey = "campo.*.temp"; // equivale al filtro MQTT campo/+/temp

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();
// 3. Declarar la cola del backend (amq.topic ya existe: no hace falta declararlo)
await canal.assertQueue(cola, { durable: true });
// 4. Ligar la cola a amq.topic
await canal.bindQueue(cola, exchange, bindingKey);

// 5. Consumir
await canal.consume(cola, (mensaje) => {
  if (mensaje === null) return;
  console.log(`${mensaje.fields.routingKey} = ${mensaje.content}`);
  // 6. Confirmar (ack)
  canal.ack(mensaje);
});
console.log("esperando mensajes MQTT (npm run puente:dispositivo -- lote1 en otra terminal)...");
