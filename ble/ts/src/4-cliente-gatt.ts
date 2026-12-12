// 4. Cliente GATT (rol central) contra esp-idf/ble_gatt_sensor (diapositivas
//    "Establecer una conexión", "L2CAP y MTU", "Operaciones de ATT", "GATT: servicios y
//    características" y "Notificaciones e indicaciones"):
//    descubre servicios y características, lee, se suscribe y escribe el LED.
//    Cada paso es una operación de ATT sobre la tabla del periférico.
//
// Uso: npm run cliente   (con ble_gatt_sensor prendido y ningún otro central conectado)
//      BLE_NOMBRE=nodo1 npm run cliente   -> otro nombre de nodo
//
// Esperado (salida real con un ESP32; la dirección, la IP y los valores cambian con cada placa):
//   buscando "nodo1"...
//   encontrado 3c:71:bf:84:b1:a2 (RSSI -40 dBm)
//   conectado
//   MTU de ATT: 256 bytes
//
//   Tabla GATT:
//   servicio 1800 (Generic Access)                     <- GAP y GATT los agrega NimBLE
//     característica 2a00 (Device Name) [read] = 6E 6F 64 6F 31
//   ...
//   servicio 181a (Environmental Sensing)
//     característica 2a6e (Temperature) [read, notify] = 89 09
//       descriptor 2902 (Client Characteristic Configuration)
//   servicio 180f (Battery Service)
//     característica 2a19 (Battery Level) [read, notify] = 64
//       descriptor 2902 (Client Characteristic Configuration)
//   servicio 7a1c00005e3b4c2d9f1a2b6c8d4e0f10
//     característica 7a1c00015e3b4c2d9f1a2b6c8d4e0f10 [read, write] = 00
//       descriptor 2901 (Characteristic User Description) "LED"
//
//   lectura: 24.26 °C
//   suscripto a la temperatura; en 4 s prendo el LED
//   notificación: 24.06 °C (66 09)        <- una cada 2 s; little endian: 0x0966 = 2406
//   LED encendido (con confirmación)
//   LED apagado
//   desconectado
//
// En el monitor del ESP32 se ve el otro lado: conexión, MTU, CCCD y escrituras.
import { buscarPorNombre, salirLimpio } from "./radio.js";
import { NOMBRE_NODO, UUID, hex, leerTemperatura } from "./comun.js";
import { sleep } from "./config.js";

// 1. Escanea hasta ver el anuncio del nodo
const p = await buscarPorNombre(NOMBRE_NODO);
// Con Ctrl+C se desconecta antes de salir
salirLimpio(() => p.disconnectAsync());

// 2. Conectar: noble manda el CONNECT_IND y espera el primer evento de conexión
await p.connectAsync();
console.log("conectado");
// Si el periférico corta la conexión (o se aleja), termina el programa
p.once("disconnect", () => {
  console.log("desconectado");
  process.exit(0);
});

// 3. Descubrimiento: Read By Group Type (servicios) y Read By Type (características)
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

// 4. Busca las dos características que usa el ejemplo por su UUID
const todas = services.flatMap((s) => s.characteristics);
const temp = todas.find((c) => c.uuid === UUID.temperatura);
const led = todas.find((c) => c.uuid === UUID.led);
if (!temp || !led) throw new Error("el dispositivo no tiene las características esperadas");

// 5. Lectura puntual (Read Request)
console.log(`\nlectura: ${leerTemperatura(await temp.readAsync())} °C`);

// 6. Suscripción: noble escribe 0x0001 en el CCCD; después llegan Handle Value Notification
temp.on("data", (data: Buffer, esNotificacion: boolean) => {
  const tipo = esNotificacion ? "notificación" : "lectura";
  console.log(`${tipo}: ${leerTemperatura(data)} °C (${hex(data)})`);
});
await temp.subscribeAsync();
console.log("suscripto a la temperatura; en 4 s prendo el LED");

// 7. Escribir el LED: prenderlo y, 4 s después, apagarlo
await sleep(4000);
// Segundo parámetro false: no es Write Command (sin respuesta)
await led.writeAsync(Buffer.from([1]), false); // Write Request: espera Write Response
console.log("LED encendido (con confirmación)");

await sleep(4000);
await led.writeAsync(Buffer.from([0]), false);
console.log("LED apagado");

// 8. Cancelar la suscripción y desconectarse
await sleep(4000);
await temp.unsubscribeAsync(); // escribe 0x0000 en el CCCD
// Al desconectar se dispara el evento "disconnect" y el programa termina
await p.disconnectAsync();
