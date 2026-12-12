// 4. POST y DELETE sobre una colección (diapositiva "Métodos y códigos de respuesta").
//    Solo contra el servidor TypeScript.
//    Comparar con 3-put-led.ts:
//      PUT  /actuadores/led  -> el cliente conoce la URI y reemplaza el estado; repetirlo deja
//                               el mismo resultado (idempotente, 2.04 Changed).
//      POST /mediciones      -> el servidor crea un recurso y elige su URI (2.01 Created +
//                               Location-Path); repetirlo crea OTRO recurso (no idempotente).
//    Por eso un CON con POST que se retransmite depende de la detección de duplicados por Message ID.
//
// Uso: npm run servidor (en otra terminal) y después npm run post
//
// Esperado (los id dependen de cuántos POST recibió antes el servidor):
//   POST #1 /mediciones -> 2.01 Location-Path: /mediciones/1
//   POST #2 /mediciones -> 2.01 Location-Path: /mediciones/2
//   GET /mediciones -> 2.05 {"1":{"temp":22.4,...},"2":{"temp":22.4,...}}
//   DELETE /mediciones/1 -> 2.02
//   GET /mediciones/1 -> 4.04
//
// En Wireshark (filtro coap): la respuesta al POST lleva dos opciones Location-Path,
// "mediciones" y el id.
import type { IncomingMessage } from "coap";
import { pedir } from "./comun.js";

// Opciones de la solicitud: el payload es JSON
const json = { "Content-Format": "application/json" };
// Location-Path es repetible (una opción por segmento). headers solo guarda la última,
// así que leemos todas las opciones del paquete.
const ubicacion = (r: IncomingMessage) =>
  "/" + (r._packet.options ?? []).filter((o) => o.name === "Location-Path").map((o) => String(o.value)).join("/");

// 1. Dos POST con el mismo cuerpo: dos recursos distintos.
const lectura = JSON.stringify({ temp: 22.4, ts: Date.now() });
const creados: string[] = [];
for (let i = 1; i <= 2; i++) {
  const r = (await pedir({ pathname: "/mediciones", method: "POST", options: json }, lectura)) as IncomingMessage;
  creados.push(ubicacion(r));
  console.log(`POST #${i} /mediciones -> ${r.code} Location-Path: ${ubicacion(r)}`);
}

// 2. La colección muestra los dos
const lista = await pedir({ pathname: "/mediciones" });
console.log(`GET /mediciones -> ${lista.code} ${lista.payload}`);

// 3. Borrar el primero, con la URI que eligió el servidor
const borrar = await pedir({ pathname: creados[0], method: "DELETE" });
console.log(`DELETE ${creados[0]} -> ${borrar.code}`); // 2.02 Deleted

// 4. Leer el borrado
const otra = await pedir({ pathname: creados[0] });
console.log(`GET ${creados[0]} -> ${otra.code}`); // 4.04: ya no existe
