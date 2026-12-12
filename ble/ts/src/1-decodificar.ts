// 1. Decodificar un anuncio byte a byte, sin radio (diapositivas "Estructura de los datos
//    del anuncio", "Eddystone" y "Comparación de formatos").
//    El anuncio (AdvData, hasta 31 bytes) es una lista de estructuras AD: largo (1 B),
//    tipo (1 B) y datos. Los beacons se distinguen por el tipo: Eddystone usa Service
//    Data (0x16) con el UUID 0xFEAA; iBeacon y AltBeacon, Manufacturer Data (0xFF).
//
// Uso: npm run decodificar                       -> usa un anuncio Eddystone TLM de ejemplo
//      npm run decodificar -- "02 01 06 ..."     -> cualquier AdvData en hexadecimal
//      (los bytes de un anuncio real se copian de nRF Connect o de npm run escaner)
//
// Esperado (con el anuncio de ejemplo):
//   AdvData (25 bytes): 02 01 06 03 03 AA FE 11 16 AA FE 20 00 0B B8 ...
//   Estructura 1: largo 2 | tipo 0x01 Flags
//     LE Limited=false LE General=true sin BR/EDR=true
//   Estructura 2: largo 3 | tipo 0x03 UUID 16 bits (completa)
//     UUID 0xFEAA (little endian)
//   Estructura 3: largo 17 | tipo 0x16 Service Data (UUID 16 bits)
//     Eddystone TLM (campos en big endian)
//       batería     0xbb8 = 3000 mV
//       temperatura 0x1780 = 23.5 °C (punto fijo 8.8)
//       ...
import {
  TIPOS_AD, separarAD, decodificarTlm, decodificarUid, decodificarFabricante, hex,
} from "./comun.js";

// Anuncio de ejemplo: Flags + UUID 0xFEAA + Service Data con un frame TLM
// (el mismo formato que emite esp-idf/ble_beacon)
const EJEMPLO =
  "02 01 06 03 03 AA FE 11 16 AA FE 20 00 0B B8 17 80 00 00 01 2C 00 00 0E 10";

// 1. Tomar el anuncio del argumento (o el de ejemplo) y pasarlo a bytes
const texto = process.argv[2] ?? EJEMPLO;
// Quita espacios y separadores, y convierte el texto hexadecimal en bytes
const adv = Buffer.from(texto.replace(/[^0-9a-f]/gi, ""), "hex");
console.log(`AdvData (${adv.length} bytes): ${hex(adv)}\n`);

// 2. Recorre las estructuras largo-tipo-valor del anuncio
for (const [i, ad] of separarAD(adv).entries()) {
  const nombre = TIPOS_AD[ad.tipo] ?? "otro";
  console.log(`Estructura ${i + 1}: largo ${ad.largo} | tipo 0x${ad.tipo.toString(16).padStart(2, "0")} ${nombre}`);
  console.log(`  datos: ${hex(ad.datos)}`);

  // 3. Cómo se interpretan los datos depende del tipo
  switch (ad.tipo) {
    case 0x01: {
      // Flags: un byte con un bit por opción
      const f = ad.datos[0];
      console.log(`  LE Limited=${!!(f & 1)} LE General=${!!(f & 2)} sin BR/EDR=${!!(f & 4)}`);
      break;
    }
    case 0x02:
    case 0x03:
      // Lista de UUID de 16 bits: 2 bytes cada uno
      for (let j = 0; j < ad.datos.length; j += 2) {
        console.log(`  UUID 0x${ad.datos.readUInt16LE(j).toString(16).toUpperCase()} (little endian)`);
      }
      break;
    case 0x08:
    case 0x09:
      // Nombre: texto UTF-8 sin terminador
      console.log(`  "${ad.datos.toString("utf8")}"`);
      break;
    case 0x0a:
      // Potencia TX: un byte con signo
      console.log(`  ${ad.datos.readInt8(0)} dBm`);
      break;
    case 0x16: {
      // Service Data: UUID del servicio (2 B, little endian) y después sus datos
      const uuid = ad.datos.readUInt16LE(0);
      const frame = ad.datos.subarray(2);
      console.log(`  UUID de servicio 0x${uuid.toString(16).toUpperCase()}`);
      if (uuid !== 0xfeaa) break;
      // Eddystone: el primer byte del frame dice qué tipo de frame es
      if (frame[0] === 0x20) {
        const t = decodificarTlm(frame);
        console.log("  Eddystone TLM (campos en big endian)");
        console.log(`    versión     ${t.version}`);
        console.log(`    batería     0x${frame.readUInt16BE(2).toString(16)} = ${t.bateriaMv} mV`);
        console.log(`    temperatura 0x${frame.readUInt16BE(4).toString(16)} = ${t.temperatura} °C (punto fijo 8.8)`);
        console.log(`    anuncios    ${t.anuncios}`);
        console.log(`    encendido   ${t.segundos} s (viene en décimas)`);
      } else if (frame[0] === 0x00) {
        const u = decodificarUid(frame);
        console.log(`  Eddystone UID espacio=${u.espacio} instancia=${u.instancia} tx0m=${u.txPower0m} dBm`);
      } else if (frame[0] === 0x10) {
        console.log("  Eddystone URL");
      }
      break;
    }
    case 0xff:
      // Manufacturer Data: Company ID (2 B, little endian) y formato propio del fabricante
      console.log(`  Company ID 0x${ad.datos.readUInt16LE(0).toString(16).padStart(4, "0")}`);
      console.log(`  ${decodificarFabricante(ad.datos) ?? "formato del fabricante desconocido"}`);
      break;
  }
}
