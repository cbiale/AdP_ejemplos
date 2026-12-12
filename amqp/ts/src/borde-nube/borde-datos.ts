// Borde y nube (diapositiva "Ejemplo: borde y nube"): el borde publica lecturas.
// Es un productor común contra el broker del borde. Que los datos lleguen a la
// nube lo resuelve el SHOVEL, configurado en el borde: toma la cola
// edge.data.salida (ligada a edge.data) y la reenvía al exchange edge.data de la nube.
//
// Si el enlace con la nube está cortado, los mensajes esperan en edge.data.salida.
//
// Uso: npm run borde:datos   (con npm run nube:datos corriendo en otra terminal)
//
// Esperado:
//   [borde] publica en edge.data: planta1.linea1.temp = 24.2
//   ...                                     <- 5 lecturas
// y en npm run nube:datos, las mismas 5 como "dato del borde".
//
// Para probar el corte: docker network disconnect adp-red adp-nube, publicar, y
// volver a conectar con docker network connect adp-red adp-nube: llegan todas.
import amqp from "amqplib";
import { AMQP_BORDE_URL } from "../config.js";

const exchange = "edge.data";

// 1. Conectarse al broker del borde
const conexion = await amqp.connect(AMQP_BORDE_URL);
// 2. Abrir un canal en modo confirm: confirmado = guardado en el borde
const canal = await conexion.createConfirmChannel();

// 3. Publicar 5 lecturas, alternando dos líneas de la planta
for (let i = 1; i <= 5; i++) {
  let linea = "linea1";
  if (i % 2 === 0) {
    linea = "linea2";
  }
  const routingKey = `planta1.${linea}.temp`;
  const valor = (20 + Math.random() * 5).toFixed(1);
  // persistent: si el borde se reinicia antes de enviarlo, no se pierde
  canal.publish(exchange, routingKey, Buffer.from(valor), { persistent: true });
  console.log(`[borde] publica en ${exchange}: ${routingKey} = ${valor}`);
}

// 4. Esperar las confirmaciones y cerrar
await canal.waitForConfirms();
await conexion.close();
