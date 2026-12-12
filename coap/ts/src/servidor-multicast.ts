// Servidor CoAP que se une al grupo "All CoAP Nodes" (RFC 7252 §12.8) (diapositiva
// "Comunicación en grupo"): 224.0.1.187 en IPv4 (en IPv6: ff0X::fd, p. ej. ff02::fd o ff05::fd).
// Representa una luminaria con un recurso /luz; el cliente es 8-multicast.ts.
//
// Uso: para tener varios nodos en una misma PC, levantar varias instancias con nombres distintos:
//   npm run servidor-multicast -- luminaria1
//   npm run servidor-multicast -- luminaria2
// Todas escuchan en udp/5683 (reuseAddr) y reciben la misma solicitud multicast.
// No levantar a la vez npm run servidor: usa el mismo puerto.
//
// Esperado (después de npm run multicast -- on):
//   luminaria1 en el grupo 224.0.1.187, udp/5683
//   PUT /luz de 192.168.1.10:45211
//   GET /luz de 192.168.1.10:40533
import coap, { type IncomingMessage, type OutgoingMessage } from "coap";

// Dirección multicast "All CoAP Nodes" en IPv4
const GRUPO = "224.0.1.187";
// Nombre del nodo, para distinguir las respuestas
const nombre = process.argv[2] ?? `nodo-${process.pid}`;
// Estado del recurso /luz
let luz = "off";

// 1. Crear el servidor unido al grupo multicast
const server = coap.createServer({ multicastAddress: GRUPO }, (req: IncomingMessage, res: OutgoingMessage) => {
  console.log(`${req.method} ${req.url} de ${req.rsinfo.address}:${req.rsinfo.port}`);
  // 2. Un solo recurso: /luz, con GET y PUT
  if (req.url !== "/luz") { res.code = "4.04"; return res.end(); }
  if (req.method === "PUT") luz = req.payload.toString();
  else if (req.method !== "GET") { res.code = "4.05"; return res.end(); }

  // 3. RFC 7252 §8.2: ante una solicitud multicast, esperar un tiempo aleatorio antes de
  // responder (Leisure) para que todos los nodos no contesten a la vez.
  const espera = Math.floor(Math.random() * 1000);
  setTimeout(() => {
    if (req.method === "PUT") res.code = "2.04"; // Changed
    // La respuesta va por unicast a quien preguntó
    res.end(`${nombre}: luz=${luz} (respondió a los ${espera} ms)`);
  }, espera);
});

// 4. Escuchar en el puerto CoAP (el mismo para todos los nodos del grupo)
server.listen(5683, () => console.log(`${nombre} en el grupo ${GRUPO}, udp/5683`));
