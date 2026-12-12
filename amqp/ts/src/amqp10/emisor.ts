// AMQP 1.0 contra RabbitMQ: emisor (rhea) (diapositivas "Conexión, sesiones y enlaces"
// y "Una transferencia completa").
// Envía 7 lecturas a la cola temperaturas, solo cuando tiene crédito.
//
// Este archivo es igual a pares/emisor.ts salvo el bloque de conexión: en AMQP 1.0
// el emisor no sabe si del otro lado hay un broker o un par.
// Acá el crédito lo da RabbitMQ, que guarda los mensajes en la cola: el emisor no
// se frena aunque no haya receptor (el crédito es por enlace, tramo a tramo).
//
// Uso: npm run amqp10:emisor   (la cola la crea npm run topic:consumidor -- temperaturas)
//
// Esperado:
//   envía lectura 1
//     entrega aceptada (1 de 7)
//   ...
//   envía lectura 7
//     entrega aceptada (7 de 7)
//
// En Wireshark (filtro amqp): open, begin, attach, flow (el crédito), un transfer por
// lectura y el disposition con el estado accepted.
import rhea, { type EventContext } from "rhea";
import { AMQP10_HOST } from "../config.js";

const direccion = "/queues/temperaturas"; // RabbitMQ 4: /queues/<nombre de la cola>
const TOTAL = 7;
let enviados = 0;
let aceptados = 0;

// ---- 1. Conexión (lo único distinto de pares/emisor.ts) ----
// Con RabbitMQ: usuario, clave y vhost ("vhost:/")
const contenedor = rhea.create_container({ id: "emisor" });
const conexion = contenedor.connect({
  host: AMQP10_HOST, port: 5672, reconnect: false,
  username: "guest", password: "guest", hostname: "vhost:/",
});
// -------------------------------------------------------------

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
