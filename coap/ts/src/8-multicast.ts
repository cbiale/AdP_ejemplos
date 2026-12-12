// 8. Comunicación en grupo (RFC 7252 §8, RFC 7390) (diapositiva "Comunicación en
//    grupo"): una solicitud NON a la dirección multicast "All CoAP Nodes" (224.0.1.187;
//    en IPv6 ff0X::fd) llega a todos los nodos del grupo, y cada uno responde por
//    unicast, después de un retardo aleatorio.
//    Una solicitud multicast siempre es NON: no tiene sentido esperar un ACK de cada nodo.
//
// Uso: antes levantar dos o más servidores, cada uno en su terminal:
//        npm run servidor-multicast -- luminaria1
//        npm run servidor-multicast -- luminaria2
//      y después: npm run multicast -- on   (u off)
//
// Esperado (el orden cambia según el retardo aleatorio de cada nodo):
//   NON PUT coap://224.0.1.187/luz on
//     192.168.1.10:5683 -> 2.04 luminaria2: luz=on (respondió a los 753 ms)
//     192.168.1.10:5683 -> 2.04 luminaria1: luz=on (respondió a los 755 ms)
//     2 respuesta(s)
//   NON GET coap://224.0.1.187/luz
//     ...
//
// En Wireshark (filtro coap): una sola solicitud a 224.0.1.187 y una respuesta
// unicast por nodo, todas con el mismo Token.
import coap, { type IncomingMessage } from "coap";

// Dirección multicast "All CoAP Nodes" en IPv4
const GRUPO = "224.0.1.187";
const ESPERA_MS = 2000; // cuánto tiempo juntamos respuestas

/**
 * Envía una solicitud NON al grupo y junta las respuestas que lleguen en ESPERA_MS.
 *
 * Una solicitud multicast puede tener muchas respuestas (una por nodo) y no se sabe
 * cuántas: por eso no sirve pedir() de comun.ts, que resuelve con la primera.
 *
 * - method: "GET" o "PUT".
 * - payload: el cuerpo (para PUT).
 *
 * Resuelve con todas las respuestas recibidas; vacío si no contestó nadie.
 */
function aTodos(method: "GET" | "PUT", payload?: string): Promise<IncomingMessage[]> {
  return new Promise((resolve) => {
    const respuestas: IncomingMessage[] = [];
    const req = coap.request({ hostname: GRUPO, pathname: "/luz", method, multicast: true, multicastTimeout: ESPERA_MS });
    req.on("response", (r: IncomingMessage) => respuestas.push(r));
    req.end(payload);
    setTimeout(() => resolve(respuestas), ESPERA_MS);
  });
}

// 1. PUT al grupo con el valor del argumento y 2. GET para leer el estado de todos
const valor = process.argv[2] ?? "on";
for (const [metodo, cuerpo] of [["PUT", valor], ["GET", undefined]] as const) {
  console.log(`NON ${metodo} coap://${GRUPO}/luz ${cuerpo ?? ""}`);
  const rs = await aTodos(metodo, cuerpo);
  // Cada respuesta viene de un nodo distinto: rsinfo dice cuál
  for (const r of rs) console.log(`  ${r.rsinfo.address}:${r.rsinfo.port} -> ${r.code} ${r.payload}`);
  console.log(`  ${rs.length} respuesta(s)`);
}
// 3. Terminar
process.exit(0);
