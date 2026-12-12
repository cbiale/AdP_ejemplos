// Utilidades compartidas por los ejemplos BLE: UUID, estructuras AD, formatos de beacon.
// Es código puro (sin radio), así que también lo usa 1-decodificar.ts.

// noble escribe los UUID en minúsculas y sin guiones
export const UUID = {
  eddystone: "feaa",
  ess: "181a", // Environmental Sensing
  temperatura: "2a6e",
  bateriaSvc: "180f",
  bateria: "2a19",
  ledSvc: "7a1c00005e3b4c2d9f1a2b6c8d4e0f10", // servicio propio del ESP32
  led: "7a1c00015e3b4c2d9f1a2b6c8d4e0f10",
} as const;

// Nombre que anuncia el nodo (CONFIG_NOMBRE_DISPOSITIVO en el ESP32)
export const NOMBRE_NODO = process.env.BLE_NOMBRE ?? "nodo1";

/** Nombres de los tipos AD más usados (Assigned Numbers del SIG). */
export const TIPOS_AD: Record<number, string> = {
  0x01: "Flags",
  0x02: "UUID 16 bits (incompleta)",
  0x03: "UUID 16 bits (completa)",
  0x06: "UUID 128 bits (incompleta)",
  0x07: "UUID 128 bits (completa)",
  0x08: "Nombre abreviado",
  0x09: "Nombre completo",
  0x0a: "Potencia TX",
  0x16: "Service Data (UUID 16 bits)",
  0xff: "Manufacturer Specific Data",
};

// Una estructura AD del anuncio
export interface EstructuraAD {
  largo: number; // bytes de tipo + datos (el byte de largo no se cuenta)
  tipo: number;  // tipo AD (ver TIPOS_AD)
  datos: Buffer; // el valor, sin largo ni tipo
}

/** Separa AdvData en estructuras: largo (1 B), tipo (1 B), datos (largo - 1 B). */
export function separarAD(adv: Buffer): EstructuraAD[] {
  const lista: EstructuraAD[] = [];
  let i = 0;
  while (i < adv.length) {
    // El primer byte de cada estructura es su largo (tipo + datos)
    const largo = adv[i];
    if (largo === 0) break; // relleno al final del anuncio
    // El largo no puede pasarse del fin del anuncio
    if (i + 1 + largo > adv.length) throw new Error(`estructura truncada en el byte ${i}`);
    // subarray no copia: los datos apuntan al mismo buffer del anuncio
    lista.push({ largo, tipo: adv[i + 1], datos: adv.subarray(i + 2, i + 1 + largo) });
    i += 1 + largo; // el largo no se cuenta a sí mismo
  }
  return lista;
}

// Campos de un frame Eddystone TLM (telemetría del beacon)
export interface Tlm {
  version: number;     // 0: sin cifrar
  bateriaMv: number;   // tensión de la batería en mV
  temperatura: number; // °C; NaN si el beacon no la mide (0x8000)
  anuncios: number;    // anuncios enviados desde que arrancó
  segundos: number;    // tiempo encendido
}

/** Decodifica un frame Eddystone TLM (lo que sigue al UUID 0xFEAA). Big endian. */
export function decodificarTlm(frame: Buffer): Tlm {
  // Byte 0: tipo de frame (0x20 = TLM); el frame TLM sin cifrar ocupa 14 bytes
  if (frame[0] !== 0x20) throw new Error(`no es TLM: tipo de frame 0x${frame[0].toString(16)}`);
  if (frame.length < 14) throw new Error("frame TLM corto");
  const temp88 = frame.readInt16BE(4); // punto fijo 8.8 con signo
  // Campos: versión (1 B), batería en mV (2 B), temperatura (2 B),
  // contador de anuncios (4 B) y tiempo encendido (4 B)
  return {
    version: frame[1],
    bateriaMv: frame.readUInt16BE(2),
    temperatura: temp88 === -0x8000 ? NaN : temp88 / 256,
    anuncios: frame.readUInt32BE(6),
    segundos: frame.readUInt32BE(10) / 10, // viene en décimas de segundo
  };
}

/** Frame Eddystone UID: potencia a 0 m, espacio de nombres e instancia. */
export function decodificarUid(frame: Buffer) {
  // Byte 0: tipo (0x00 = UID), byte 1: potencia a 0 m con signo,
  // bytes 2-11: espacio de nombres (10 B), bytes 12-17: instancia (6 B)
  return {
    txPower0m: frame.readInt8(1),
    espacio: frame.subarray(2, 12).toString("hex"),
    instancia: frame.subarray(12, 18).toString("hex"),
  };
}

/** Reconoce iBeacon y AltBeacon dentro de Manufacturer Data. */
export function decodificarFabricante(m: Buffer): string | undefined {
  const empresa = m.readUInt16LE(0); // el Company ID va en little endian
  // iBeacon: Company ID de Apple (0x004C), tipo 0x02 y largo 0x15 (21 bytes)
  if (empresa === 0x004c && m[2] === 0x02 && m[3] === 0x15 && m.length >= 25) {
    // UUID (16 B), major (2 B) y minor (2 B) en big endian, potencia a 1 m (1 B)
    const uuid = m.subarray(4, 20).toString("hex");
    return `iBeacon uuid=${uuid} major=${m.readUInt16BE(20)} minor=${m.readUInt16BE(22)} tx1m=${m.readInt8(24)} dBm`;
  }
  // AltBeacon: código 0xBEAC con cualquier Company ID; identificador de 20 bytes
  if (m[2] === 0xbe && m[3] === 0xac && m.length >= 26) {
    return `AltBeacon id=${m.subarray(4, 24).toString("hex")} ref1m=${m.readInt8(24)} dBm`;
  }
  return undefined;
}

/** Distancia estimada con el modelo log-distancia: RSSI = TX(1 m) - 10·n·log10(d). */
export function distancia(rssi: number, tx1m: number, n = 2.5): number {
  // n: exponente de pérdida (2 en espacio libre, 2,5 a 4 en interiores)
  return 10 ** ((tx1m - rssi) / (10 * n));
}

/** Zonas como las de iOS: el RSSI no da metros confiables. */
export function zona(metros: number): string {
  if (metros < 0.5) return "inmediato";
  if (metros < 3) return "cerca";
  return "lejos";
}

/** Temperatura GATT 0x2A6E: sint16 en centésimas de grado, little endian. */
export const leerTemperatura = (b: Buffer) => b.readInt16LE(0) / 100;

// Buffer -> "02 01 06 ...": cada byte en hexadecimal con dos dígitos
export const hex = (b: Buffer) => [...b].map((x) => x.toString(16).padStart(2, "0").toUpperCase()).join(" ");
