// Borde y nube (diapositiva "Ejemplo: borde y nube"): la nube recibe los datos del borde.
// Es un consumidor común contra el broker de la nube: lee edge.data.queue,
// ligada a edge.data con #. El shovel del borde publica ahí lo que sale del borde.
//
// Uso: npm run nube:datos   (y después npm run borde:datos)
//
// Esperado:
//   [nube] esperando datos en edge.data.queue (Ctrl+C para salir)
//   [nube] dato del borde: planta1.linea1.temp = 24.2
//   ...
import amqp from "amqplib";
import { AMQP_NUBE_URL } from "../config.js";

const cola = "edge.data.queue";

// 1. Conectarse al broker de la nube
const conexion = await amqp.connect(AMQP_NUBE_URL);
// 2. Abrir un canal
const canal = await conexion.createChannel();

// 3. Consumir (la cola y el binding ya existen: los crea broker/iniciar_borde_nube.sh)
await canal.consume(cola, (mensaje) => {
  if (mensaje === null) return;
  console.log(`[nube] dato del borde: ${mensaje.fields.routingKey} = ${mensaje.content}`);
  // 4. Confirmar (ack)
  canal.ack(mensaje);
});
console.log(`[nube] esperando datos en ${cola} (Ctrl+C para salir)`);
