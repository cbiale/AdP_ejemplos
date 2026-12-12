// Monitor: suscriptor con comodines (diapositivas "Topics" y "Mensajes retenidos").
// Se suscribe a la presencia, la temperatura y los eventos de TODOS los lotes con el
// comodín +, que reemplaza exactamente un nivel del topic: campo/+/temp recibe
// campo/lote1/temp y campo/lote2/temp, pero no campo/lote1/sala/temp.
// De cada mensaje muestra lo que trae el PUBLISH: QoS, flag retain y las propiedades
// de MQTT 5 (Content Type, User Properties) que agrega sensor.ts.
//
// Uso: npm run monitor   (y en otra terminal npm run sensor, o el ESP32 mqtt_sensor)
//
// Esperado:
//   suscripto a campo/+/estado con QoS 1          <- una línea por filtro (SUBACK)
//   campo/lote1/estado = online  [RETENIDO qos=1]  <- llega apenas se suscribe
//   campo/lote1/temp = 22.3  [qos=0 type=text/plain]
//   campo/lote1/eventos = {"tipo":"resumen",...}  [qos=1 type=application/json user={...}]
//
// En Wireshark (filtro mqtt): SUBSCRIBE con los tres filtros y un SUBACK con un
// código por filtro (la QoS otorgada o 0x80 si el broker lo rechazó).
import mqtt from "mqtt";
import { MQTT_URL } from "./config.js";

// 1. Conectarse al broker con MQTT 5 (protocolVersion: 5; por defecto mqtt.js usa 3.1.1).
//    clientId fijo para reconocerlo en el dashboard de EMQX (http://localhost:18083)
const client = mqtt.connect(MQTT_URL, { protocolVersion: 5, clientId: "monitor" });

// 2. Suscribirse al conectar. "connect" se repite en cada reconexión: con una sesión
//    no persistente (la de este cliente) el broker olvida las suscripciones, así que
//    hay que volver a pedirlas cada vez.
client.on("connect", () => {
  client.subscribe(
    // Un filtro por tipo de dato, cada uno con la QoS máxima que acepta el monitor.
    // El broker entrega con la MENOR entre la QoS publicada y esta: si un sensor
    // publicara la temperatura con QoS 1, al monitor igual le llegaría con QoS 0
    { "campo/+/estado": { qos: 1 }, "campo/+/temp": { qos: 0 }, "campo/+/eventos": { qos: 1 } },
    (err, granted) => {
      if (err) throw err;
      // 3. SUBACK: la QoS otorgada a cada filtro. Puede ser menor a la pedida si el
      //    broker tiene un máximo configurado; 128 (0x80) significa rechazado
      granted?.forEach((g) => console.log(`suscripto a ${g.topic} con QoS ${g.qos}`));
    },
  );
});

// 4. Recibir. packet es el PUBLISH completo: además de topic y payload trae qos,
//    retain y las propiedades de MQTT 5
client.on("message", (topic, payload, packet) => {
  const p = packet.properties ?? {};
  const extra = [
    // retain = true al RECIBIR significa que llegó por ser el retenido del topic
    // (al suscribirse), no por una publicación nueva
    packet.retain ? "RETENIDO" : "",
    `qos=${packet.qos}`,
    // Content Type: describe el payload; MQTT no lo interpreta (agnóstico de los datos)
    p.contentType ? `type=${p.contentType}` : "",
    // User Properties: metadatos clave-valor definidos por la aplicación
    p.userProperties ? `user=${JSON.stringify(p.userProperties)}` : "",
  ].filter(Boolean).join(" ");
  console.log(`${topic} = ${payload.toString()}  [${extra}]`);
});
