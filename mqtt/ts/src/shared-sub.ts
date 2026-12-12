// Suscripción compartida (diapositivas "Salto de versión a MQTT 5" y "Ejemplo de
// suscripciones compartidas").
// Con un filtro común, cada suscriptor recibe una COPIA de cada mensaje. Con
// $share/<grupo>/<filtro>, los suscriptores del mismo grupo forman uno solo y el broker
// REPARTE los mensajes entre ellos: cada mensaje lo recibe un único worker. Sirve para
// balancear la carga de un backend corriendo varias instancias.
// El grupo se identifica por el nombre Y el filtro: $share/backend/campo/+/eventos y
// $share/backend/campo/# son grupos distintos.
// Es lo mismo que varios consumidores de una misma cola en AMQP (amqp/ts/src/work/).
//
// Uso: npm run share
//
// Esperado (el reparto exacto depende de la estrategia del broker; EMQX usa
// round_robin por defecto):
//   worker 1 <- campo/lote2/eventos: evento 1
//   worker 2 <- campo/lote1/eventos: evento 2
//   ...                                          <- 6 eventos en total, ninguno repetido
//
// En el dashboard de EMQX (http://localhost:18083), Subscriptions muestra las dos
// suscripciones $share del grupo backend.
import mqtt from "mqtt";
import { MQTT_URL, sleep } from "./config.js";

// 1. Dos workers, cada uno con su conexión, en el mismo grupo ("backend")
const workers = [1, 2].map((i) => {
  const c = mqtt.connect(MQTT_URL, { protocolVersion: 5, clientId: `worker-${i}` });
  // 2. Suscripción compartida: $share/<grupo>/<filtro>. El topic que reciben es el
  //    real (campo/loteN/eventos), sin el prefijo $share
  c.on("connect", () => c.subscribe("$share/backend/campo/+/eventos", { qos: 1 }));
  c.on("message", (topic, msg) => console.log(`worker ${i} <- ${topic}: ${msg}`));
  return c;
});

// 3. Un publicador que no sabe nada de los workers: publica en topics comunes
const pub = mqtt.connect(MQTT_URL, { protocolVersion: 5 });
pub.on("connect", async () => {
  await sleep(500); // espera a que los workers se suscriban
  // 4. Seis eventos alternando entre lote1 y lote2; publishAsync espera el PUBACK
  for (let n = 1; n <= 6; n++) await pub.publishAsync(`campo/lote${n % 2 + 1}/eventos`, `evento ${n}`, { qos: 1 });
  await sleep(500); // deja llegar los últimos mensajes
  // 5. Cerrar todo
  pub.end(); workers.forEach((w) => w.end());
});
