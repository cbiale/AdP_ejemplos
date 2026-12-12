// 1. Descubrimiento de recursos (diapositiva "Descubrimiento de recursos").
// Un cliente que no conoce al servidor le pide GET /.well-known/core (RFC 6690). La
// respuesta, en formato link-format (Content-Format 40), lista cada recurso con sus
// atributos: rt (tipo de recurso), if (interfaz), obs (se puede observar), ct
// (Content-Format que devuelve) y sz (tamaño estimado).
//
// Uso: npm run servidor (en otra terminal) y después npm run descubrir
//      COAP_HOST=<ip del ESP32> npm run descubrir   (contra esp-idf/coap_server)
//
// Esperado (contra el servidor TypeScript):
//   código 2.05, Content-Format application/link-format
//      </sensores/temp>;rt="temperature";if="sensor";obs;ct=50
//      </actuadores/led>;rt="light";if="actuator";ct=0
//      </log>;rt="log";sz=1900
//      ...
//
// En Wireshark (filtro coap): un CON GET con Uri-Path ".well-known" y "core" (una
// opción por segmento) y el ACK 2.05 con el listado.
import { pedir } from "./comun.js";

// 1. Pedir el listado
const res = await pedir({ pathname: "/.well-known/core" });
// 2. Mostrar el código y el formato de la respuesta
console.log(`código ${res.code}, Content-Format ${res.headers["Content-Format"]}`);
// 3. Un enlace por recurso: en link-format van separados por coma
for (const enlace of res.payload.toString().split(",")) console.log("  ", enlace);
