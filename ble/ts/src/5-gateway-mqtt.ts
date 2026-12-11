// 5. Gateway BLE → MQTT: el patrón de la filmina "Dónde encaja en IoT".
//    Del lado BLE es un central (cliente GATT); del lado IP, un cliente MQTT.
//      notificación 0x2A6E  ->  campo/<nodo>/temperatura   (QoS 0)
//      notificación 0x2A19  ->  campo/<nodo>/bateria       (retenido)
//      campo/<nodo>/led     ->  escritura de la característica LED ("on" / "off")
//      campo/<nodo>/estado  =   online | sin-ble | offline (LWT)
//    Probar con: mosquitto_sub -t "campo/nodo1/#" -v  y  mosquitto_pub -t campo/nodo1/led -m on
import mqtt from "mqtt";
import type { Characteristic } from "@abandonware/noble";
import { buscarPorNombre, salirLimpio, type Peripheral } from "./radio.js";
import { NOMBRE_NODO, UUID, leerTemperatura } from "./comun.js";
import { MQTT_URL, sleep } from "./config.js";

// Prefijo de todos los topics de este nodo
const BASE = `campo/${NOMBRE_NODO}`;

// Conexión al broker; la librería reconecta sola si se corta
const broker = mqtt.connect(MQTT_URL, {
  clientId: `gateway-ble-${NOMBRE_NODO}`,
  // Si el gateway se cae, el broker publica "offline" por él
  will: { topic: `${BASE}/estado`, payload: Buffer.from("offline"), qos: 1, retain: true },
});
// Se llama con cada (re)conexión: ahí se renueva la suscripción a los comandos
broker.on("connect", () => {
  console.log(`MQTT conectado a ${MQTT_URL}`);
  broker.subscribe(`${BASE}/led`, { qos: 1 });
});

let led: Characteristic | undefined; // disponible solo mientras hay conexión BLE
let periferico: Peripheral | undefined;
let saliendo = false; // true después de Ctrl+C

// MQTT -> BLE: un comando del topic se traduce en un Write Request
broker.on("message", async (topic, payload) => {
  const cmd = payload.toString().trim();
  if (!led) return console.log(`comando "${cmd}" descartado: no hay conexión BLE`);
  try {
    await led.writeAsync(Buffer.from([cmd === "on" ? 1 : 0]), false); // con respuesta
    console.log(`${topic} = ${cmd} -> LED escrito`);
  } catch (e) {
    console.log(`error al escribir el LED: ${e}`);
  }
});

// Una sesión BLE completa: buscar, conectar, suscribirse y esperar la desconexión
async function sesionBle(): Promise<void> {
  const p = await buscarPorNombre(NOMBRE_NODO);
  periferico = p;
  await p.connectAsync();
  // Descubre solo los servicios y características que usa el puente (menos tráfico)
  const { characteristics } = await p.discoverSomeServicesAndCharacteristicsAsync(
    [UUID.ess, UUID.bateriaSvc, UUID.ledSvc],
    [UUID.temperatura, UUID.bateria, UUID.led],
  );
  const buscar = (u: string) => characteristics.find((c) => c.uuid === u);
  const temp = buscar(UUID.temperatura);
  const bat = buscar(UUID.bateria);
  led = buscar(UUID.led);
  if (!temp) throw new Error("falta la característica de temperatura");

  // BLE -> MQTT: cada notificación es una publicación
  temp.on("data", (d: Buffer) => {
    const v = leerTemperatura(d).toFixed(2);
    // QoS 0: si se pierde una medición, llega otra a los 2 s
    broker.publish(`${BASE}/temperatura`, v, { qos: 0 });
    console.log(`${BASE}/temperatura = ${v}`);
  });
  bat?.on("data", (d: Buffer) => {
    // Retenido: quien se suscriba después recibe el último nivel conocido
    broker.publish(`${BASE}/bateria`, String(d[0]), { qos: 1, retain: true });
    console.log(`${BASE}/bateria = ${d[0]} %`);
  });
  // Escribe el CCCD: a partir de acá llegan las notificaciones
  await temp.subscribeAsync();
  if (bat) {
    // La batería se notifica cada ~60 s: se lee una vez para publicar ya el valor.
    // noble también emite "data" con las lecturas, así que el manejador de arriba la publica
    await bat.readAsync(); // valor inicial
    await bat.subscribeAsync();
  }
  // Estado retenido: reemplaza el "offline" o "sin-ble" anterior
  broker.publish(`${BASE}/estado`, "online", { qos: 1, retain: true });
  console.log("puente activo");

  // Queda acá hasta que se corte la conexión BLE
  await new Promise<void>((r) => p.once("disconnect", () => r()));
  led = undefined;
  periferico = undefined;
  // Si la desconexión la pidió Ctrl+C, el estado correcto es "offline" (no "sin-ble")
  if (saliendo) return;
  // El gateway sigue vivo (no hay LWT), pero no llega al nodo
  broker.publish(`${BASE}/estado`, "sin-ble", { qos: 1, retain: true });
  console.log("se perdió la conexión BLE; vuelvo a buscar");
}

// Salida ordenada con Ctrl+C: el broker no envía el LWT, así que se publica "offline" a mano
salirLimpio(async () => {
  saliendo = true;
  broker.publish(`${BASE}/estado`, "offline", { qos: 1, retain: true });
  await periferico?.disconnectAsync();
  await broker.endAsync();
});

// Reintento: si el nodo se aleja o se reinicia, el gateway lo vuelve a encontrar
for (;;) {
  try {
    await sesionBle();
  } catch (e) {
    console.log(`error BLE: ${e}`);
    // Si falló a mitad de camino, corta la conexión que haya quedado abierta
    await periferico?.disconnectAsync().catch(() => {});
  }
  // Pausa antes de volver a escanear
  await sleep(2000);
}
