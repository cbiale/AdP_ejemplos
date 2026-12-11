// 4. Cliente GATT (rol central) contra esp-idf/ble_gatt_sensor:
//    descubre servicios y características, lee, se suscribe y escribe el LED.
//    BLE_NOMBRE=nodo1 npm run cliente
import { buscarPorNombre, salirLimpio } from "./radio.js";
import { NOMBRE_NODO, UUID, hex, leerTemperatura } from "./comun.js";
import { sleep } from "./config.js";

// Escanea hasta ver el anuncio del nodo
const p = await buscarPorNombre(NOMBRE_NODO);
// Con Ctrl+C se desconecta antes de salir
salirLimpio(() => p.disconnectAsync());

// Conectar: noble manda el CONNECT_IND y espera el primer evento de conexión
await p.connectAsync();
console.log("conectado");
// Si el periférico corta la conexión (o se aleja), termina el programa
p.once("disconnect", () => {
  console.log("desconectado");
  process.exit(0);
});

// Descubrimiento: Read By Group Type (servicios) y Read By Type (características)
const { services } = await p.discoverAllServicesAndCharacteristicsAsync();
// noble pide la MTU (Exchange MTU Request) al conectar, antes que el descubrimiento:
// recién ahora p.mtu tiene el valor negociado. Si sigue en null, quedó la de 23 bytes
console.log(`MTU de ATT: ${p.mtu ?? 23} bytes`);
console.log("\nTabla GATT:");
for (const s of services) {
  console.log(`servicio ${s.uuid}${s.name ? ` (${s.name})` : ""}`);
  for (const c of s.characteristics) {
    let valor = "";
    // properties sale de la declaración de la característica (read, write, notify...)
    if (c.properties.includes("read")) valor = ` = ${hex(await c.readAsync())}`; // Read Request
    console.log(`  característica ${c.uuid}${c.name ? ` (${c.name})` : ""} [${c.properties.join(", ")}]${valor}`);
    // Descriptores: Find Information sobre los handles que siguen al valor
    for (const d of await c.discoverDescriptorsAsync()) {
      // 0x2901: descripción para el usuario; 0x2902: CCCD
      const v = d.uuid === "2901" ? ` "${(await d.readValueAsync()).toString()}"` : "";
      console.log(`    descriptor ${d.uuid}${d.name ? ` (${d.name})` : ""}${v}`);
    }
  }
}

// Busca las dos características que usa el ejemplo por su UUID
const todas = services.flatMap((s) => s.characteristics);
const temp = todas.find((c) => c.uuid === UUID.temperatura);
const led = todas.find((c) => c.uuid === UUID.led);
if (!temp || !led) throw new Error("el dispositivo no tiene las características esperadas");

// Lectura puntual
console.log(`\nlectura: ${leerTemperatura(await temp.readAsync())} °C`);

// Suscripción: noble escribe 0x0001 en el CCCD; después llegan Handle Value Notification
temp.on("data", (data: Buffer, esNotificacion: boolean) => {
  const tipo = esNotificacion ? "notificación" : "lectura";
  console.log(`${tipo}: ${leerTemperatura(data)} °C (${hex(data)})`);
});
await temp.subscribeAsync();
console.log("suscripto a la temperatura; en 4 s prendo el LED");

await sleep(4000);
// Segundo parámetro false: no es Write Command (sin respuesta)
await led.writeAsync(Buffer.from([1]), false); // Write Request: espera Write Response
console.log("LED encendido (con confirmación)");

await sleep(4000);
await led.writeAsync(Buffer.from([0]), false);
console.log("LED apagado");

await sleep(4000);
await temp.unsubscribeAsync(); // escribe 0x0000 en el CCCD
// Al desconectar se dispara el evento "disconnect" y el programa termina
await p.disconnectAsync();
