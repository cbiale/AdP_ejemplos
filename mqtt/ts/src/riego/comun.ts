// Utilidades compartidas por la válvula y el operador del ejemplo de QoS 2.
import type { MqttClient, Packet } from "mqtt";

// Topic de las órdenes de riego del lote 1. Va bajo cmd/: es una orden al
// dispositivo, no una lectura (backend.ts ignora campo/<id>/cmd/...)
export const TOPIC_RIEGO = "campo/lote1/cmd/riego";

// Paquetes que intervienen en la entrega de un mensaje según la QoS:
//   QoS 0: PUBLISH
//   QoS 1: PUBLISH -> PUBACK
//   QoS 2: PUBLISH -> PUBREC -> PUBREL -> PUBCOMP
const DE_ENTREGA = new Set(["publish", "puback", "pubrec", "pubrel", "pubcomp"]);

/**
 * Muestra en la consola cada paquete de entrega que el cliente envía o recibe, con
 * su Packet Identifier, que es lo que une los paquetes de un mismo intercambio.
 *
 * Usa los eventos "packetsend" y "packetreceive" de mqtt.js, que se disparan con
 * cada paquete MQTT, no solo con los mensajes. Es lo mismo que se ve en Wireshark
 * con el filtro mqtt, pero desde el punto de vista de un cliente.
 *
 * - cliente: la conexión a observar.
 * - nombre: cómo se lo identifica en la consola ("operador", "válvula").
 *
 * Formato: "operador -> PUBLISH id=7 qos=2" (envía) y "operador <- PUBREC id=7" (recibe).
 * DUP aparece cuando un PUBLISH es un reenvío.
 */
export function mostrarPaquetes(cliente: MqttClient, nombre: string) {
  const mostrar = (sentido: string, p: Packet) => {
    if (!DE_ENTREGA.has(p.cmd)) return; // CONNECT, SUBSCRIBE, PINGREQ, etc.: no interesan acá
    const id = "messageId" in p && p.messageId !== undefined ? ` id=${p.messageId}` : "";
    const qos = p.cmd === "publish" ? ` qos=${p.qos}${p.dup ? " DUP" : ""}` : "";
    console.log(`  ${nombre} ${sentido} ${p.cmd.toUpperCase()}${id}${qos}`);
  };
  cliente.on("packetsend", (p) => mostrar("->", p));
  cliente.on("packetreceive", (p) => mostrar("<-", p));
}
