// 2. GET confirmable (CON) y no confirmable (NON) (diapositivas "Cuatro tipos de
// mensaje", "Confiabilidad sobre UDP" y "Métodos y códigos de respuesta").
// CON pide confirmación: si no llega el ACK, el cliente retransmite (con espera
// exponencial). NON no se confirma ni se retransmite: sirve para lecturas frecuentes,
// donde perder una no importa.
//
// Uso: npm run servidor (en otra terminal) y después npm run get
//
// Esperado:
//   GET CON -> 2.05 {"temp":22}
//   GET NON -> 2.05 {"temp":22}
//   GET /no/existe -> 4.04
//
// En Wireshark (filtro coap) se ve la diferencia: CON recibe un ACK con
// la respuesta adentro (piggyback); NON recibe otra respuesta NON.
import { pedir } from "./comun.js";

// 1. GET confirmable (por defecto en pedir)
const con = await pedir({ pathname: "/sensores/temp" });
console.log(`GET CON -> ${con.code} ${con.payload}`);

// 2. El mismo GET, no confirmable
const non = await pedir({ pathname: "/sensores/temp", confirmable: false });
console.log(`GET NON -> ${non.code} ${non.payload}`);

// 3. Un recurso que no existe
const nada = await pedir({ pathname: "/no/existe" });
console.log(`GET /no/existe -> ${nada.code}`); // 4.04: un error es un código, no un RST
