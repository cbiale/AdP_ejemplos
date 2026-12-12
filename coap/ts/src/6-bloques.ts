// 6. Transferencia por bloques (Block2, RFC 7959) (diapositivas "Transferencias por
// bloques (RFC 7959)" y "Block1, Block2 y sus bits"). Solo contra el servidor TypeScript.
// Un mensaje CoAP tiene que entrar en un datagrama sin fragmentar: el servidor parte
// /log (~1,9 KB) en bloques y el cliente los pide uno por uno con la opción Block2
// (número de bloque, bit M de "hay más" y tamaño).
// node-coap pide los bloques y entrega el payload ya reensamblado.
//
// Uso: npm run servidor (en otra terminal) y después npm run bloques
//
// Esperado:
//   2.05: 1889 bytes, 100 líneas
//   muestra 0: 20.0 C
//   muestra 1: 20.1 C
//   muestra 2: 20.2 C
//   ...
//
// En Wireshark (filtro coap): un par GET/ACK por bloque. Cada respuesta lleva la
// opción Block2 con el número de bloque, el tamaño y M=1, salvo la última (M=0).
import { pedir } from "./comun.js";

// 1. Un GET común: los bloques los resuelve node-coap
const res = await pedir({ pathname: "/log" });
// 2. Mostrar el tamaño total y las primeras líneas
const texto = res.payload.toString();
console.log(`${res.code}: ${res.payload.length} bytes, ${texto.split("\n").length} líneas`);
console.log(texto.split("\n").slice(0, 3).join("\n"), "\n...");
