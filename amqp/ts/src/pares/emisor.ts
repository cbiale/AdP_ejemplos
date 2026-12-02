// AMQP 1.0 entre pares, SIN broker: emisor (rhea).
// Se conecta directo al receptor y le envía 7 lecturas, solo cuando tiene crédito.
//
// Este archivo es igual a amqp10/emisor.ts salvo el bloque de conexión: en AMQP 1.0
// el emisor no sabe si del otro lado hay un broker o un par.
// Acá el crédito lo da el receptor: cuando se queda sin crédito, el emisor espera.
//
// Uso: npm run pares:emisor    (con npm run pares:receptor corriendo en otra terminal)
import rhea, { type EventContext } from "rhea";
import { PARES_HOST, PARES_PUERTO } from "../config.js";

const direccion = "lecturas"; // entre pares la dirección es la que acuerden los dos
const TOTAL = 7;
let enviados = 0;
let aceptados = 0;

// ---- 1. Conexión (lo único distinto de amqp10/emisor.ts) ----
// Directo al receptor: no hay usuario, clave ni vhost
const contenedor = rhea.create_container({ id: "emisor" });
const conexion = contenedor.connect({
  host: PARES_HOST, port: PARES_PUERTO, reconnect: false,
});
// --------------------------------------------------------------

// 2. Abrir un enlace de envío (sender) hacia la dirección
const emisor = conexion.open_sender({ target: { address: direccion } });

// 3. Cada 500 ms intenta enviar la próxima lectura, solo si tiene crédito
const intervalo = setInterval(() => {
  if (enviados === TOTAL) {
    clearInterval(intervalo);
    return;
  }
  if (emisor.sendable()) {
    enviados++;
    emisor.send({ body: `lectura ${enviados}`, application_properties: { n: enviados } });
    console.log(`envía lectura ${enviados}`);
  } else {
    console.log("sin crédito, espero");
  }
}, 500);

// 4. El otro lado confirma cada entrega con una disposition "accepted"
emisor.on("accepted", () => {
  aceptados++;
  console.log(`  entrega aceptada (${aceptados} de ${TOTAL})`);
  if (aceptados === TOTAL) {
    conexion.close();
  }
});

// 5. Terminar al cerrar la conexión, o avisar si no se pudo conectar
conexion.on("connection_close", () => process.exit(0));
conexion.on("disconnected", (contexto: EventContext) => {
  console.error(`no se pudo conectar: ${contexto.error}`);
  process.exit(1);
});
