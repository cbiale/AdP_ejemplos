# Bluetooth LE

Solo el gateway (ejemplo 5) necesita broker: EMQX (`../broker/iniciar_emqx.sh`).

## TypeScript (`ts/`)

```bash
cd ts && npm install
```

| Script | Qué muestra |
|---|---|
| `npm run decodificar` | 1. decodifica un AdvData byte a byte, sin radio (por defecto, un anuncio Eddystone TLM; acepta otro hex como argumento) |
| `npm run escaner` | 2. escáner: dispositivos, RSSI, nombre, servicios; reconoce iBeacon, AltBeacon y Eddystone |
| `npm run tlm` | 3. observer Eddystone: decodifica TLM y UID, promedia el RSSI y estima la zona |
| `npm run cliente` | 4. cliente GATT: recorre la tabla, lee, se suscribe a la temperatura y escribe el LED |
| `npm run gateway` | 5. gateway BLE → MQTT: notificaciones a `campo/nodo1/...` y `campo/nodo1/led` al LED |
| `npm run web` | 6. sirve `web/ble.html` en http://localhost:8080/ble.html (Web Bluetooth) |

Variables de entorno: `MQTT_URL`, `BLE_NOMBRE` (por defecto `nodo1`), `BLE_TX1M` (por defecto `-59`).

### Bluetooth desde la PC

`@abandonware/noble` compila un módulo nativo en `npm install` (necesita las herramientas de compilación de Node y, en Linux, `libbluetooth-dev` y `libudev-dev`). Soporta Linux (BlueZ), macOS y Windows 10+.

En Linux, para no correr como root:

```bash
sudo apt install bluetooth bluez libbluetooth-dev libudev-dev
sudo setcap cap_net_raw+eip $(eval readlink -f $(which node))
```

El permiso queda en ese ejecutable de `node`: con nvm hay que repetir el `setcap` cada vez que se cambia de versión (`nvm use`, `nvm install`) o se actualiza Node.

Si BlueZ tiene tomado el adaptador y noble no lo ve: `sudo systemctl stop bluetooth` y `sudo hciconfig hci0 up` (o usar un segundo adaptador USB con `NOBLE_HCI_DEVICE_ID=1`).

Web Bluetooth funciona solo en navegadores basados en Chromium (Chrome, Edge) y desde `https` o `localhost`. En Linux puede hacer falta habilitar `chrome://flags/#enable-experimental-web-platform-features`.

Si se usaron los ejemplos de TypeScript antes que la página, Chrome puede conectarse pero no encontrar los servicios (`No Services matching UUID ... found in Device` después de unos 30 s). noble reprograma por HCI las máscaras de eventos del adaptador y quedan así al salir, de modo que BlueZ (que usa Chrome) ya no recibe los eventos que necesita. Se arregla apagando y prendiendo el adaptador, que lo vuelve a configurar desde cero: `bluetoothctl power off` y `bluetoothctl power on` (corta los demás dispositivos Bluetooth conectados).

## ESP-IDF

- **ble_beacon**: no necesita Wi-Fi. Opcional: el último byte de la instancia UID en "Ejemplo BLE beacon" (uno por grupo). Probar con `npm run escaner` (bytes del frame TLM) y `npm run tlm` (frame decodificado).
- **ble_gatt_sensor**: nombre del dispositivo y GPIO del LED en "Ejemplo BLE GATT". Probar primero con `npm run cliente` (tabla GATT, lectura, notificaciones y escritura del LED) y después con `npm run gateway` y la página web. Un solo central a la vez: cortar cada programa (Ctrl+C) antes de correr el siguiente.
  - **LED**: por defecto es el GPIO 2. Algunas placas tienen ahí un LED de usuario (la DOIT DevKit V1 y sus clones), pero muchas solo tienen el LED de encendido, que queda siempre prendido y no se controla (por ejemplo, la ESP32-DevKitC). En ese caso hay que conectar un LED externo: pin D2 → resistencia de 220–330 Ω → pata larga del LED, y pata corta → GND. Para usar otro pin, cambiarlo en menuconfig (evitar los GPIO 6 a 11, que usa la memoria flash). El log serie muestra cada escritura (`LED encendido` / `LED apagado`), así que se puede comprobar aunque no se vea el LED.

## Sugerencias para la clase

Los ejemplos siguen las dos diapositivas de demostración: "Ejemplos en vivo: beacons" (`ble_beacon` con `npm run escaner` y `npm run tlm`) y "Ejemplos en vivo: GATT y gateway" (`ble_gatt_sensor` con `npm run cliente`, `npm run gateway` y la página web). `decodificar` es complementario.

- **Decodificar un anuncio**: `npm run decodificar` recorre las estructuras AD paso a paso. Se le puede pasar otro anuncio en hexadecimal: `npm run decodificar -- "02 01 06 ..."`.
- **Zonas por RSSI**: con `npm run tlm` corriendo, alejar el beacon y tapar la antena con la mano: el RSSI cambia varios dB sin moverlo.
- **Gateway**: ver los mensajes con `mosquitto_sub -t 'campo/nodo1/#' -v` (o en el dashboard de EMQX) y prender el LED con `mosquitto_pub -t campo/nodo1/led -m on`. Apagar el ESP32: el estado pasa a `sin-ble` y el gateway lo vuelve a buscar.

### Aplicaciones para explorar sin programar

Los alumnos pueden repetir las pruebas por su cuenta con:

- **nRF Connect for Mobile** (Nordic, Android e iOS): escanea, muestra los bytes crudos del anuncio (en Android; iOS los oculta), se conecta y permite leer, escribir y activar notificaciones. La versión de escritorio necesita una placa o un dongle de Nordic.
- **`chrome://bluetooth-internals`** (Chrome, con el Bluetooth de la PC): escanea, se conecta y lista servicios, características y descriptores; permite leer y escribir. Los valores aparecen en el orden en que llegan (little endian: `0x2a09` es 0x092A = 23,46 °C). En Linux lo maneja BlueZ, que al conectar se suscribe por su cuenta a Service Changed y al nivel de batería. Si antes se usó noble, apagar y prender el adaptador (ver "Bluetooth desde la PC").
