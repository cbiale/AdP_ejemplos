// 3. PUT sobre un actuador (diapositiva "Métodos y códigos de respuesta").
// PUT reemplaza el estado de un recurso cuya URI conoce el cliente. Es idempotente:
// repetirlo deja el mismo resultado, así que no importa si un CON se retransmite.
//
// Uso: npm run servidor (en otra terminal) y después npm run put -- on   (u off)
//      COAP_HOST=<ip del ESP32> npm run put -- on   (prende el LED de coap_server)
//
// Esperado:
//   PUT led=on -> 2.04
//   GET led -> on
// Con un valor que no es on ni off, el servidor responde 4.00 Bad Request.
import { pedir } from "./comun.js";

// 1. El valor a escribir, del argumento (por defecto "on")
const valor = process.argv[2] ?? "on";
// 2. PUT con el valor en el payload
const put = await pedir({ pathname: "/actuadores/led", method: "PUT" }, valor);
console.log(`PUT led=${valor} -> ${put.code}`); // 2.04 Changed o 4.00 Bad Request

// 3. Leer el recurso para confirmar el cambio
const get = await pedir({ pathname: "/actuadores/led" });
console.log(`GET led -> ${get.payload}`);
