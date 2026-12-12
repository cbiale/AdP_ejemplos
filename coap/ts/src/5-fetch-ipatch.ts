// 5. FETCH e iPATCH (RFC 8132) (diapositiva "Nuevos métodos: FETCH, PATCH e iPATCH").
//    Solo contra el servidor TypeScript.
// FETCH es un GET con cuerpo: el cliente dice qué parte del recurso quiere, sin
// meterlo en la URI. PATCH e iPATCH cambian solo una parte del recurso; iPATCH es la
// variante idempotente (repetirlo deja el mismo estado), PATCH no lo es.
//
// Uso: npm run servidor (en otra terminal) y después npm run fetch
//
// Esperado:
//   FETCH /sensores -> 2.05 {"temp":22,"hum":61}
//   iPATCH #1 -> 2.04; estado {"apertura":50,"modo":"manual"}
//   iPATCH #2 -> 2.04; estado {"apertura":50,"modo":"manual"}   <- el mismo: idempotente
//
// En Wireshark (filtro coap): los códigos de método 0.05 (FETCH) y 0.07 (iPATCH).
import { pedir } from "./comun.js";

// Opciones de la solicitud: el payload es JSON
const json = { "Content-Format": "application/json" } as const;

// 1. FETCH: un GET con cuerpo; el cuerpo dice qué campos queremos
const f = await pedir({ pathname: "/sensores", method: "FETCH", options: json }, JSON.stringify({ campos: ["temp", "hum"] }));
console.log(`FETCH /sensores -> ${f.code} ${f.payload}`);

// 2. iPATCH: cambio parcial e idempotente (repetirlo no cambia el resultado).
//    Solo cambia apertura; modo queda como estaba
for (let i = 0; i < 2; i++) {
  const p = await pedir({ pathname: "/actuadores/valvula", method: "iPATCH", options: json }, JSON.stringify({ apertura: 50 }));
  const v = await pedir({ pathname: "/actuadores/valvula" });
  console.log(`iPATCH #${i + 1} -> ${p.code}; estado ${v.payload}`);
}
