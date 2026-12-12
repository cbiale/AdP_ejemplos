// Borde y nube (diapositiva "Ejemplo: borde y nube"): el borde recibe la configuración
// que publica la nube.
// Es un consumidor común contra el broker del borde. La cola edge.cfg.queue está
// ligada a edge.cfg.all y a edge.cfg.target (con edge.config.001); esos exchanges
// están federados con los de la nube, así que reciben lo que se publica allá.
//
// Uso: npm run borde:config   (y después npm run nube:config)
//
// Esperado:
//   [borde] esperando configuración en edge.cfg.queue (Ctrl+C para salir)
//   [borde] configuración de edge.cfg.all (routing key ""): {"periodo":30}
//   [borde] configuración de edge.cfg.target (routing key "edge.config.001"): {"umbral":25}
// La de edge.config.002 no llega: es para otro borde.
import amqp from "amqplib";
import { AMQP_BORDE_URL } from "../config.js";

const cola = "edge.cfg.queue";

// 1. Conectarse al broker del borde
const conexion = await amqp.connect(AMQP_BORDE_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();

// 3. Consumir (la cola y los bindings ya existen: los crea broker/iniciar_borde_nube.sh)
await canal.consume(cola, (mensaje) => {
  if (mensaje === null) return;
  console.log(`[borde] configuración de ${mensaje.fields.exchange} (routing key "${mensaje.fields.routingKey}"): ${mensaje.content}`);
  // 4. Confirmar (ack)
  canal.ack(mensaje);
});
console.log(`[borde] esperando configuración en ${cola} (Ctrl+C para salir)`);
