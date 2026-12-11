// Acceso a la radio con @abandonware/noble (rol central / observer).
// Linux: usa BlueZ por HCI; correr con sudo o dar permisos a node (ver README).
import noble, { type Peripheral } from "@abandonware/noble";

export { noble, type Peripheral };

/** Espera a que el adaptador esté encendido. */
export function radioLista(): Promise<void> {
  return new Promise((resolve, reject) => {
    // Se llama con cada cambio de estado del adaptador
    const revisar = (estado: string) => {
      if (estado === "poweredOn") return resolve();
      // Sin adaptador o sin permisos: no tiene sentido seguir esperando
      if (estado === "unsupported" || estado === "unauthorized") {
        reject(new Error(`adaptador Bluetooth: ${estado}`));
      } else {
        console.log(`adaptador: ${estado}; esperando...`);
      }
    };
    // Si ya está encendido, el evento stateChange no se repite
    if (noble._state === "poweredOn") return resolve();
    noble.on("stateChange", revisar);
  });
}

/** Escanea hasta encontrar un periférico con ese nombre. */
export async function buscarPorNombre(nombre: string, servicios: string[] = []): Promise<Peripheral> {
  await radioLista();
  console.log(`buscando "${nombre}"...`);
  return new Promise((resolve) => {
    // Se llama con cada anuncio recibido; el nombre viene del campo AD 0x09
    // (en el anuncio o en la scan response)
    const alDescubrir = (p: Peripheral) => {
      if (p.advertisement.localName !== nombre) return;
      // Encontrado: deja de escuchar y detiene el escaneo antes de conectar
      noble.removeListener("discover", alDescubrir);
      noble.stopScanning();
      console.log(`encontrado ${p.address || p.id} (RSSI ${p.rssi} dBm)`);
      resolve(p);
    };
    noble.on("discover", alDescubrir);
    // Filtra por UUID de servicio (lista vacía = todos); false: sin duplicados
    noble.startScanning(servicios, false);
  });
}

/** Cierra la conexión y la radio al salir con Ctrl+C. */
export function salirLimpio(alSalir?: () => Promise<void> | void) {
  // noble registra su propio manejador de SIGINT al iniciar la radio y, si queda
  // último en la lista, sale con exit(1) sin esperar nuestra limpieza. Por eso el
  // nuestro se registra recién con la radio lista: así queda después del de noble
  radioLista().then(() => process.on("SIGINT", async () => {
    try {
      // Limpieza propia del ejemplo (desconectar, avisar al broker, etc.)
      await alSalir?.();
      await noble.stopScanningAsync();
    } finally {
      // Sale aunque la limpieza falle
      process.exit(0);
    }
  }), () => {}); // si la radio no arranca, el error ya lo informa el ejemplo
}
