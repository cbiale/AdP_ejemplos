// 3. Observer de beacons Eddystone (pareja de esp-idf/ble_beacon).
//    Filtra el UUID 0xFEAA, decodifica TLM y UID, promedia el RSSI y estima la zona.
//    BLE_TX1M=-59 npm run tlm   -> potencia medida a 1 m (calibrar con el beacon real)
import { noble, radioLista, salirLimpio, type Peripheral } from "./radio.js";
import { UUID, decodificarTlm, decodificarUid, distancia, zona } from "./comun.js";

const TX_1M = Number(process.env.BLE_TX1M ?? -59); // dBm a 1 m
const VENTANA = 10; // lecturas de RSSI que se promedian

// Lo que se recuerda de cada beacon entre anuncios
interface Estado {
  rssi: number[];
  ultimoTlm?: string;
  uid?: string;
}
const beacons = new Map<string, Estado>();

// Cada anuncio recibido llega acá
noble.on("discover", (p: Peripheral) => {
  // Busca el Service Data de 0xFEAA dentro del anuncio
  const sd = p.advertisement.serviceData?.find((s) => s.uuid === UUID.eddystone);
  if (!sd) return; // no es Eddystone

  // Agrega el RSSI a la ventana del beacon y descarta el más viejo
  const e = beacons.get(p.id) ?? { rssi: [] };
  beacons.set(p.id, e);
  e.rssi.push(p.rssi);
  if (e.rssi.length > VENTANA) e.rssi.shift();

  // El RSSI de un solo paquete varía varios dB: se promedia una ventana
  const prom = e.rssi.reduce((a, b) => a + b, 0) / e.rssi.length;
  const d = distancia(prom, TX_1M);

  // El primer byte del frame dice el tipo: 0x00 UID, 0x20 TLM
  const frame = sd.data;
  if (frame[0] === 0x00) {
    const u = decodificarUid(frame);
    const uid = `${u.espacio}/${u.instancia}`;
    // La identidad no cambia: se muestra solo la primera vez (o si cambia)
    if (uid !== e.uid) console.log(`[${p.address || p.id}] UID ${uid}`);
    e.uid = uid;
    return;
  }
  if (frame[0] !== 0x20) return;

  const t = decodificarTlm(frame);
  const resumen = `${(t.bateriaMv / 1000).toFixed(2)} V  ${t.temperatura.toFixed(2)} °C  ${t.anuncios} anuncios  ${t.segundos} s`;
  // Mientras el beacon no cambie los datos, llegan muchos anuncios iguales
  const nuevo = resumen !== e.ultimoTlm;
  e.ultimoTlm = resumen;
  if (nuevo) {
    console.log(
      `[${p.address || p.id}] TLM ${resumen} | RSSI ${p.rssi} (prom. ${prom.toFixed(1)}) dBm ` +
        `≈ ${d.toFixed(1)} m → ${zona(d)}`,
    );
  }
});

salirLimpio();
await radioLista();
// Filtra por el UUID 0xFEAA: solo llegan anuncios Eddystone
await noble.startScanningAsync([UUID.eddystone], true); // duplicados: queremos cada anuncio
console.log(`escuchando Eddystone (TX a 1 m = ${TX_1M} dBm); Ctrl+C para terminar`);
