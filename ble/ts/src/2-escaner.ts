// 2. Escáner (rol observer): muestra cada dispositivo que anuncia y reconoce beacons.
//    noble escanea en modo activo: también recibe la scan response (SCAN_RSP).
import { noble, radioLista, salirLimpio, type Peripheral } from "./radio.js";
import { UUID, decodificarFabricante, decodificarTlm, decodificarUid, hex } from "./comun.js";

const vistos = new Map<string, number>(); // dispositivo -> cantidad de anuncios

// Arma una línea de texto por cada campo del anuncio que noble ya decodificó
function describir(p: Peripheral): string[] {
  const a = p.advertisement;
  const lineas: string[] = [];
  if (a.localName) lineas.push(`nombre "${a.localName}"`);
  if (a.txPowerLevel !== undefined) lineas.push(`potencia TX ${a.txPowerLevel} dBm`);
  if (a.serviceUuids?.length) lineas.push(`servicios ${a.serviceUuids.join(", ")}`);

  // Service Data (tipo 0x16): noble separa el UUID de los datos
  for (const sd of a.serviceData ?? []) {
    if (sd.uuid === UUID.eddystone && sd.data[0] === 0x20) {
      const t = decodificarTlm(sd.data);
      lineas.push(`Eddystone TLM: ${t.bateriaMv} mV, ${t.temperatura.toFixed(2)} °C, ${t.segundos} s`);
    } else if (sd.uuid === UUID.eddystone && sd.data[0] === 0x00) {
      const u = decodificarUid(sd.data);
      lineas.push(`Eddystone UID: ${u.espacio}/${u.instancia}`);
    } else {
      lineas.push(`Service Data ${sd.uuid}: ${hex(sd.data)}`);
    }
  }
  // Manufacturer Data (tipo 0xFF): incluye el Company ID
  if (a.manufacturerData) {
    lineas.push(decodificarFabricante(a.manufacturerData) ?? `Manufacturer Data: ${hex(a.manufacturerData)}`);
  }
  return lineas;
}

// Cada anuncio (o scan response) recibido llega acá
noble.on("discover", (p: Peripheral) => {
  const n = (vistos.get(p.id) ?? 0) + 1;
  vistos.set(p.id, n);
  if (n > 1 && n % 20 !== 0) return; // con duplicados: mostrar uno de cada 20

  // Conectable: el tipo de PDU es ADV_IND (no ADV_NONCONN_IND)
  const conectable = p.connectable ? "conectable" : "no conectable";
  console.log(`\n${p.address || p.id} (${p.addressType}) RSSI ${p.rssi} dBm, ${conectable}, anuncio n.º ${n}`);
  for (const l of describir(p)) console.log(`  ${l}`);
});

salirLimpio(() => console.log(`\n${vistos.size} dispositivos distintos`));

await radioLista();
// Lista de servicios vacía: sin filtro, se ven todos los dispositivos.
// allowDuplicates=true: reporta cada anuncio, no solo el primero de cada dispositivo
await noble.startScanningAsync([], true);
console.log("escaneando; Ctrl+C para terminar");
