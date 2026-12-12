# Bluetooth LE

Ejemplos de la clase de Bluetooth, en el orden de las diapositivas. Siguen las dos diapositivas de demostración: "Ejemplos en vivo: beacons" (`ble_beacon` con `npm run escaner` y `npm run tlm`) y "Ejemplos en vivo: GATT y gateway" (`ble_gatt_sensor` con `npm run cliente`, `npm run gateway` y la página web). `decodificar` es complementario y no necesita radio.

Los programas TypeScript usan la radio de la PC con noble (ver "Bluetooth desde la PC") y se corren con su `npm run`. Solo el gateway (ejemplo 5) necesita broker: EMQX (`../broker/iniciar_emqx.sh`).

```bash
cd ts && npm install     # una sola vez para todos los ejemplos
```

Variables de entorno: `MQTT_URL`, `BLE_NOMBRE` (por defecto `nodo1`), `BLE_TX1M` (por defecto `-59`).

## Advertising y beacons

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `1-decodificar.ts` | `npm run decodificar` (o `-- "02 01 06 ..."`) | un AdvData byte a byte, sin radio: estructuras AD, Flags, UUID y el frame Eddystone TLM |
| `2-escaner.ts` | `npm run escaner` | escáner: dispositivos, RSSI, nombre, servicios; reconoce iBeacon, AltBeacon y Eddystone |
| `3-observer-tlm.ts` | `npm run tlm` | observer Eddystone: decodifica TLM y UID, promedia el RSSI y estima la zona |
| `esp-idf/ble_beacon` | `idf.py build flash monitor` | beacon Eddystone no conectable: TLM durante 8 s y UID durante 2 s, cada 100 ms |

Para probar:
- **Decodificar un anuncio**: `npm run decodificar` recorre las estructuras AD paso a paso. Se le puede pasar otro anuncio en hexadecimal: `npm run decodificar -- "02 01 06 ..."`. Conviene empezar por el TLM de ejemplo y seguir con un iBeacon: la estructura AD es la misma, pero cambia el tipo (0x16 Service Data en Eddystone, 0xFF Manufacturer Data en iBeacon y AltBeacon).
- **Escáner**: el ESP32 aparece como "no conectable" y con los bytes del frame TLM; también aparecen los demás dispositivos BLE del lugar.
- **Zonas por RSSI**: con `npm run tlm` corriendo, alejar el beacon y tapar la antena con la mano: el RSSI cambia varios dB sin moverlo, así que la distancia es solo una estimación.

## Conexión y GATT

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `esp-idf/ble_gatt_sensor` | `idf.py build flash monitor` | periférico con temperatura (Read + Notify), batería (Read + Notify) y un LED (Read + Write); el monitor muestra cada conexión, MTU, CCCD y escritura |
| `4-cliente-gatt.ts` | `npm run cliente` | cliente GATT: recorre la tabla, lee, se suscribe a la temperatura y escribe el LED |
| `web/ble.html` | `npm run web` → http://localhost:8080/ble.html | lo mismo desde el navegador, con Web Bluetooth |

Un solo central a la vez: cortar cada programa (Ctrl+C) antes de correr el siguiente.

Para probar:
- **Del otro lado**: con el monitor del ESP32 abierto, `npm run cliente` muestra los parámetros de conexión (`conectado: intervalo 45.00 ms, latencia 0, timeout 420 ms`), la MTU negociada, la escritura del CCCD (`notify=1`) y cada escritura del LED.
- **Little endian**: la temperatura llega como `92 09` = 0x0992 = 2450 centésimas = 24,50 °C.

## Gateway BLE → MQTT

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `5-gateway-mqtt.ts` | `npm run gateway` (con EMQX y `ble_gatt_sensor`) | notificaciones a `campo/nodo1/temperatura` y `campo/nodo1/bateria`, `campo/nodo1/led` al LED y el estado en `campo/nodo1/estado` |

Para probar:
- Ver los mensajes con `mosquitto_sub -t 'campo/nodo1/#' -v` (o en el dashboard de EMQX, http://localhost:18083) y prender el LED con `mosquitto_pub -t campo/nodo1/led -m on`.
- Apagar el ESP32: el estado pasa a `sin-ble` y el gateway lo vuelve a buscar. Cortar el gateway con Ctrl+C: el estado pasa a `offline`.

## Herramientas de análisis

Para repetir las pruebas por cuenta propia, sin programar:

- **nRF Connect for Mobile** (Nordic, Android e iOS): escanea, muestra los bytes crudos del anuncio (en Android; iOS los oculta), se conecta y permite leer, escribir y activar notificaciones. La versión de escritorio necesita una placa o un dongle de Nordic.
- **`chrome://bluetooth-internals`** (Chrome, con el Bluetooth de la PC): escanea, se conecta y lista servicios, características y descriptores; permite leer y escribir. Los valores aparecen en el orden en que llegan (little endian: `0x2a09` es 0x092A = 23,46 °C). En Linux lo maneja BlueZ, que al conectar se suscribe por su cuenta a Service Changed y al nivel de batería. Si antes se usó noble, apagar y prender el adaptador (ver "Bluetooth desde la PC").
- **`sudo btmon`** (Linux): muestra el tráfico HCI del adaptador, con los LE Advertising Report y los paquetes ATT de la conexión.

## Bluetooth desde la PC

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
- **ble_gatt_sensor**: nombre del dispositivo y GPIO del LED en "Ejemplo BLE GATT". Probar primero con `npm run cliente` (tabla GATT, lectura, notificaciones y escritura del LED) y después con `npm run gateway` y la página web.
  - **LED**: por defecto es el GPIO 2. Algunas placas tienen ahí un LED de usuario (la DOIT DevKit V1 y sus clones), pero muchas solo tienen el LED de encendido, que queda siempre prendido y no se controla (por ejemplo, la ESP32-DevKitC). En ese caso hay que conectar un LED externo: pin D2 → resistencia de 220–330 Ω → pata larga del LED, y pata corta → GND. Para usar otro pin, cambiarlo en menuconfig (evitar los GPIO 6 a 11, que usa la memoria flash). El log serie muestra cada escritura (`LED encendido` / `LED apagado`), así que se puede comprobar aunque no se vea el LED.
