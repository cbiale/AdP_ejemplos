# MQTT

Ejemplos de la clase de MQTT, con los casos de las diapositivas. Los programas TypeScript están en `ts/src/` y cada uno se corre con su `npm run`. Los roles que tienen que estar separados (sensor y monitor, válvula y operador) van en programas distintos, que se corren en terminales distintas y no se conocen entre sí: solo comparten el broker y los topics.

```bash
cd ts && npm install             # una sola vez para todos los ejemplos
../../broker/iniciar_emqx.sh     # EMQX: MQTT en 1883
```

Dashboard de EMQX: http://localhost:18083 (admin/public, pide cambiarla al entrar). Ahí se ven los clientes conectados, sus sesiones, las suscripciones (incluidas las compartidas `$share`) y los mensajes retenidos.

Todos los ejemplos usan MQTT 5 y topics de la forma `campo/<lote>/<magnitud>`, con el id del dispositivo en el topic como recomiendan las diapositivas.

## Publicar, suscribirse y presencia

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `monitor.ts` | `npm run monitor` | suscriptor con el comodín `+` (`campo/+/estado`, `campo/+/temp`, `campo/+/eventos`); muestra la QoS otorgada en el SUBACK y, de cada mensaje, QoS, retenido y propiedades MQTT 5 |
| `sensor.ts` | `npm run sensor` (otro lote: `SENSOR_ID=lote2 npm run sensor`) | LWT y "online" retenidos, sesión persistente, telemetría con QoS 0 cada 1 s, evento con QoS 1 cada 5 s, Message Expiry, Content Type y User Properties |
| `backend.ts` | `npm run backend`, con el sensor corriendo | suscriptor con `#` (`campo/#`) que guarda todo en memoria y lo sirve por HTTP (Express); sesión persistente |

Para probar:
- **Presencia con LWT**: con `npm run monitor` y `npm run sensor` en dos terminales, matar el sensor con `kill -9 <pid>`. A los 10 s (Will Delay) el monitor recibe `campo/lote1/estado = offline`: lo publicó el broker. Con Ctrl+C, en cambio, el sensor envía DISCONNECT, el broker descarta el Will y el `offline` lo publica el propio sensor.
- **Retenido**: con el sensor corriendo (o después de matarlo), cortar el monitor y volver a levantarlo: recibe el estado al instante, marcado `RETENIDO`, sin esperar una publicación nueva.
- **Sesión persistente del backend**: cortar el backend con Ctrl+C, esperar unos 15 s y volver a levantarlo. Muestra `sessionPresent=true` y recibe de golpe lo publicado mientras estaba caído: los eventos (QoS 1) y también las temperaturas (QoS 0). Guardar QoS 0 para una sesión persistente es opcional en el estándar: EMQX lo hace por defecto (`mqtt.mqueue_store_qos0`) y Mosquitto no (`queue_qos0_messages false`). Por eso lo que no se puede perder va con QoS 1. Message Expiry (60 s en las temperaturas) descarta las lecturas encoladas que ya no sirven.
- **API del backend**:
  ```bash
  curl localhost:3000/dispositivos                     # lista, con estado y magnitudes
  curl localhost:3000/dispositivos/lote1               # estado y último valor de cada magnitud
  curl localhost:3000/dispositivos/lote1/temp          # historial (los últimos 100)
  curl localhost:3000/dispositivos/lote1/temp/ultimo   # último valor
  ```
  El puerto se cambia con `PUERTO`. El almacenamiento es en memoria y se pierde al cerrar: en un sistema real iría a una base de datos.

## Calidad de servicio: QoS 2

La orden "regar N minutos" no es idempotente: si llega dos veces, riega el doble. Es el caso de QoS 2 (un duplicado causa un error o un costo). Una orden idempotente, como `on`/`off` del LED, se resuelve con QoS 1.

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `riego/` | `npm run riego:valvula`, después `npm run riego:operador` (otra terminal) | el operador publica `regar 5` con QoS 2 (PUBLISH → PUBREC → PUBREL → PUBCOMP) y `regar 3` con QoS 1 (PUBLISH → PUBACK); la válvula muestra los mismos intercambios de su lado y acumula 8 minutos |

Para probar:
- **Cada tramo tiene su QoS**: con `npm run riego:valvula -- 1` la válvula se suscribe con QoS 1 y `regar 5`, publicada con QoS 2, le llega con `qos=1` (PUBLISH + PUBACK). El broker entrega con la menor entre la QoS publicada y la suscripta.
- **Sin suscriptor**: correr el operador sin la válvula. El broker confirma igual (PUBCOMP, PUBACK) y descarta las órdenes: la QoS garantiza la entrega al broker, no que alguien esté escuchando.
- Los Packet Identifier de la válvula los elige el broker y no coinciden con los del operador: son dos intercambios independientes.

## MQTT 5: request/response y suscripción compartida

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `request-response.ts` | `npm run rr` | el backend pregunta con Response Topic y Correlation Data, y el dispositivo responde en ese topic con la misma correlación (como `correlation_id` en AMQP o el Token en CoAP) |
| `shared-sub.ts` | `npm run share` | dos workers en `$share/backend/campo/+/eventos`: el broker reparte los 6 eventos entre ellos, sin repetir ninguno |

Para probar:
- **Suscripción compartida contra suscripción común**: levantar `npm run monitor` y después correr `npm run share`. El monitor, con una suscripción común a `campo/+/eventos`, recibe los 6 eventos; los dos workers se los reparten.

## Wireshark

Con el filtro `mqtt` (puerto 1883, interfaz loopback) se ve:
- el **CONNECT** del sensor con el Will (topic, payload, QoS, retain), Clean Start, Keep Alive y las propiedades (Session Expiry, Will Delay), y el **CONNACK** con Session Present;
- el **SUBSCRIBE** del monitor con tres filtros y el **SUBACK** con un código por filtro (la QoS otorgada);
- cada evento como **PUBLISH + PUBACK** con el mismo Packet Identifier, y la temperatura como un PUBLISH suelto (QoS 0);
- en el ejemplo de riego, los **cuatro paquetes de QoS 2** en los dos tramos (operador ↔ broker y broker ↔ válvula);
- **PINGREQ/PINGRESP** en un cliente que solo recibe, como el monitor: cada 60 s, el keep alive por defecto de mqtt.js (el sensor publica cada segundo y nunca llega a necesitarlos).

## ESP-IDF (`esp-idf/mqtt_sensor`)

El mismo dispositivo que `sensor.ts`, en C con esp-mqtt: presencia con LWT y retenido, temperatura con QoS 0 cada 2 s, evento con QoS 1 cada 10 s y un LED que se maneja desde `campo/<id>/cmd/led`.

Configurar en menuconfig, menú "Ejemplo MQTT", la URI del broker con la IP de la PC (no `localhost`: para el ESP32, `localhost` es él mismo), el id del sensor y el GPIO del LED.

Para probar:
- Con `npm run monitor` (y `npm run backend`) se ven sus mensajes igual que los de `sensor.ts`.
- El LED: `mosquitto_pub -t campo/lote1/cmd/led -m on` (o `-m off`).
- Desenchufar el ESP32: pasado el keep alive (1,5 × 30 s), el monitor recibe `offline`. esp-mqtt usa MQTT 3.1.1, así que no hay Will Delay.
