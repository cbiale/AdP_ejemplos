# Ejemplos IoT: MQTT, CoAP, AMQP y Bluetooth LE

Ejemplos de clase en TypeScript (Node.js 20+) y ESP-IDF (5.1+). Hay una carpeta por protocolo y cada proyecto es independiente: tiene sus propias dependencias y se instala y corre por separado.

```
broker/                 un script por broker: EMQX (MQTT), RabbitMQ 4 (AMQP + plugin MQTT) y RabbitMQ borde/nube
mqtt/
  ts/                   monitor, sensor, backend HTTP con almacenamiento, QoS 2 (riego), request/response, suscripción compartida (mqtt.js 5, Express)
  esp-idf/mqtt_sensor/  sensor MQTT con LWT, retenido, QoS 0/1 y LED por comando
coap/
  ts/                   servidor y clientes paso a paso (node-coap)
  esp-idf/coap_server/  servidor CoAP (libcoap) con recurso observable y actuador
  esp-idf/coap_client/  cliente CoAP (libcoap): descubre, observa la temperatura y prende un LED remoto
amqp/
  ts/                   exchanges, work queue, confirms, RPC, puente MQTT, AMQP 1.0, federation y shovel (amqplib, rhea)
ble/
  ts/                   decodificador, escáner, observer TLM, cliente GATT, gateway BLE → MQTT (noble)
  esp-idf/ble_beacon/   beacon Eddystone (NimBLE, broadcaster): alterna frames TLM y UID
  esp-idf/ble_gatt_sensor/ servidor GATT (NimBLE, periférico): temperatura, batería y LED
  web/ble.html          cliente Web Bluetooth
```

Cada carpeta tiene su README con los ejemplos, cómo correrlos y qué probar con ellos.

## Brokers

```bash
broker/iniciar_emqx.sh        # MQTT (mqtt/ y el gateway de ble/)
broker/iniciar_rabbitmq.sh    # AMQP (amqp/)
broker/iniciar_borde_nube.sh  # AMQP: dos RabbitMQ con federation y shovel (amqp/)
```

Cada uno se levanta por separado, solo cuando hace falta. CoAP no necesita broker. Detalle de puertos y consolas en [broker/README.md](broker/README.md).

## Proyectos TypeScript

En la carpeta `ts/` de cada protocolo:

```bash
npm install
npm run check            # chequeo de tipos
npm run <ejemplo>        # ver el README del protocolo
```

## Proyectos ESP-IDF

Requiere ESP-IDF 5.1 o superior. En cada proyecto:

```bash
idf.py set-target esp32      # o esp32s3, esp32c3...
idf.py menuconfig            # menú "Wi-Fi" (si usa Wi-Fi) y el menú "Ejemplo …" del proyecto
idf.py build flash monitor
```

| Proyecto | Menús de menuconfig |
|---|---|
| `mqtt/esp-idf/mqtt_sensor` | "Wi-Fi"; "Ejemplo MQTT": URI del broker, id del sensor, GPIO del LED |
| `coap/esp-idf/coap_server` | "Wi-Fi"; "Ejemplo CoAP": GPIO del LED |
| `coap/esp-idf/coap_client` | "Wi-Fi"; "Ejemplo CoAP cliente": URI del servidor, umbral |
| `ble/esp-idf/ble_beacon` | "Ejemplo BLE beacon": último byte de la instancia UID |
| `ble/esp-idf/ble_gatt_sensor` | "Ejemplo BLE GATT": nombre del dispositivo, GPIO del LED |

La conexión Wi-Fi está escrita a mano en `main/wifi.c` de cada proyecto, con un comentario por paso. El ESP32 clásico solo se conecta a redes de 2,4 GHz. Los proyectos BLE no usan Wi-Fi, pero necesitan un chip con Bluetooth LE (el ESP32-S2 no tiene).

La temperatura y la batería son simuladas en todos los proyectos; reemplazar por el sensor y el ADC reales.
