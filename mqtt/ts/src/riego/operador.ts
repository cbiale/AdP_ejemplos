// QoS 2: operador (diapositiva "Calidad de servicio"). Publica dos órdenes de riego y
// termina, mostrando los paquetes de cada intercambio con el broker:
//   "regar 5" con QoS 2 ("exactamente una vez"): PUBLISH -> PUBREC -> PUBREL -> PUBCOMP
//   "regar 3" con QoS 1 ("al menos una vez"):    PUBLISH -> PUBACK
//
// Por qué QoS 1 no alcanza para esta orden: el emisor guarda el PUBLISH hasta recibir
// el PUBACK; si el PUBACK se pierde (corte de red, reconexión), lo reenvía con DUP = 1.
// El broker no puede saber si es un mensaje nuevo o un reenvío y lo entrega otra vez:
// la válvula riega 6 minutos en lugar de 3.
// QoS 2 lo evita en dos pasos: con el PUBREC el receptor dice "ya lo tengo" (y guarda
// el Packet Identifier para descartar reenvíos); con el PUBREL el emisor dice "ya no
// lo voy a reenviar" (y el receptor puede olvidar el identificador); el PUBCOMP cierra.
// Cuesta el doble de paquetes y un viaje de ida y vuelta más que QoS 1.
//
// Uso: npm run riego:operador   (con npm run riego:valvula corriendo en otra terminal)
//
// Esperado (mqtt.js arranca los Packet Identifier en un número al azar):
//   publicando "regar 5" con QoS 2
//     operador -> PUBLISH id=31554 qos=2
//     operador <- PUBREC id=31554
//     operador -> PUBREL id=31554
//     operador <- PUBCOMP id=31554
//   "regar 5" entregada al broker
//   publicando "regar 3" con QoS 1
//     operador -> PUBLISH id=31555 qos=1
//     operador <- PUBACK id=31555
//   "regar 3" entregada al broker
//
// "Entregada al broker" es solo el tramo operador -> broker: la entrega a la válvula
// es otro intercambio, que el operador no ve (si no hay válvula conectada, el broker
// confirma igual y descarta la orden).
// En Wireshark (filtro mqtt) se ven los dos tramos a la vez, cada uno con sus propios
// Packet Identifier.
import mqtt from "mqtt";
import { MQTT_URL } from "../config.js";
import { TOPIC_RIEGO, mostrarPaquetes } from "./comun.js";

// 1. Conectarse al broker
const cliente = mqtt.connect(MQTT_URL, { protocolVersion: 5, clientId: "operador" });
// 2. Mostrar los paquetes de entrega que van y vienen
mostrarPaquetes(cliente, "operador");

cliente.on("connect", async () => {
  // 3. Orden con QoS 2. publishAsync resuelve cuando termina el intercambio: con
  //    QoS 2, al recibir el PUBCOMP
  console.log('publicando "regar 5" con QoS 2');
  await cliente.publishAsync(TOPIC_RIEGO, "regar 5", { qos: 2 });
  console.log('"regar 5" entregada al broker');

  // 4. La misma clase de orden con QoS 1, para comparar: resuelve con el PUBACK
  console.log('publicando "regar 3" con QoS 1');
  await cliente.publishAsync(TOPIC_RIEGO, "regar 3", { qos: 1 });
  console.log('"regar 3" entregada al broker');

  // 5. Desconectarse (DISCONNECT ordenado)
  await cliente.endAsync();
});

// Errores de conexión o de protocolo (por ejemplo, el broker no está levantado)
cliente.on("error", (e) => console.error("error:", e.message));
