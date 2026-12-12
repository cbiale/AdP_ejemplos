# CoAP

Ejemplos de la clase de CoAP, en el orden de las diapositivas. No necesita broker: el cliente le habla directamente al servidor por UDP (puerto 5683). Los clientes TypeScript están numerados del 1 al 8 y cada uno se corre con su `npm run`; el servidor va en otra terminal.

```bash
cd ts && npm install     # una sola vez para todos los ejemplos
npm run servidor         # en una terminal aparte, para los ejemplos 1 a 7
```

Por defecto los clientes van a `localhost`. Para usar el ESP32 como servidor: `COAP_HOST=<ip del ESP32> npm run <ejemplo>`.

## Solicitudes y respuestas

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `servidor.ts` | `npm run servidor` | servidor con todos los recursos: observable, PUT, POST/DELETE, FETCH, iPATCH, Block2, `/.well-known/core`; una línea por solicitud |
| `1-descubrimiento.ts` | `npm run descubrir` | GET `/.well-known/core`: los recursos con sus atributos (`rt`, `if`, `obs`, `ct`, `sz`) |
| `2-get-con-non.ts` | `npm run get` | GET confirmable y no confirmable; un recurso inexistente da 4.04 (un código, no un RST) |
| `3-put-led.ts` | `npm run put -- on` (u `off`) | PUT sobre el LED: idempotente, 2.04 Changed |
| `4-post-delete.ts` | `npm run post` | POST crea recursos en `/mediciones` (2.01 + Location-Path, no idempotente) y DELETE los borra (2.02). Solo servidor TypeScript |

Para probar:
- **CON contra NON**: con Wireshark (filtro `coap`, interfaz loopback) mientras corre `npm run get`. El GET CON recibe un ACK con la respuesta adentro (piggyback); el NON recibe otra NON.
- **Idempotencia**: correr dos veces `npm run put -- on` deja el mismo estado; en `npm run post`, los dos POST con el mismo cuerpo crean dos mediciones distintas.
- **Error**: `npm run put -- azul` devuelve 4.00 Bad Request.

## Extensiones: FETCH/iPATCH, bloques y Observe

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `5-fetch-ipatch.ts` | `npm run fetch` | FETCH pide solo `temp` y `hum`; dos iPATCH iguales dejan el mismo estado. Solo servidor TypeScript |
| `6-bloques.ts` | `npm run bloques` | `/log` (~1,9 KB) llega en bloques (Block2) y node-coap lo entrega reensamblado. Solo servidor TypeScript |
| `7-observe.ts` | `npm run observe` | registro con Observe = 0 y una notificación cada 2 s durante 10 s; al cancelar, el RST da de baja la observación |

Para probar:
- **Bloques**: en Wireshark, un par GET/ACK por bloque, con la opción Block2 (número, tamaño y M).
- **Observe**: en Wireshark, todas las notificaciones llevan el Token del GET inicial. Después de "observación cancelada", la siguiente notificación recibe un RST y el servidor deja de notificar (en su consola no aparecen más envíos).

## Comunicación en grupo (multicast)

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `servidor-multicast.ts` | `npm run servidor-multicast -- luminaria1` (y `luminaria2`, en otra terminal) | nodo que se une al grupo All CoAP Nodes (224.0.1.187) y responde después de un retardo aleatorio |
| `8-multicast.ts` | `npm run multicast -- on` | NON PUT y GET a `coap://224.0.1.187/luz`: una solicitud, una respuesta unicast por nodo |

La dirección de CoAP es **224.0.1.187** en IPv4 y **ff0X::fd** en IPv6 (`ff02::fd` enlace local, `ff05::fd` sitio), RFC 7252 §12.8. Los servidores multicast y `npm run servidor` usan el mismo puerto (udp/5683): no levantarlos a la vez en la misma PC. Para que respondan nodos de otras PC, la red tiene que dejar pasar multicast (muchas redes Wi-Fi lo filtran).

## Wireshark

Con el filtro `coap` se ve:
- el **encabezado de 4 bytes** (versión, tipo, TKL, código y Message ID) y el **Token**;
- las **opciones** codificadas por delta: Uri-Path (una por segmento), Content-Format, Observe, Block2, Location-Path;
- **CON + ACK** con el mismo Message ID, y la respuesta piggyback dentro del ACK;
- en Observe, las notificaciones con el **mismo Token** y un número de secuencia creciente;
- en multicast, una solicitud a 224.0.1.187 y varias respuestas unicast.

## ESP-IDF

| Proyecto | Qué hace | Cómo se prueba |
|---|---|---|
| `esp-idf/coap_server` | servidor con `/sensores/temp` (observable), `/actuadores/led` (GET y PUT) y `/.well-known/core` | `COAP_HOST=<ip del ESP32> npm run observe` (o `descubrir`, `get`, `put`). POST/DELETE, FETCH, iPATCH y bloques son solo del servidor TypeScript |
| `esp-idf/coap_client` | descubre los recursos, observa `/sensores/temp` y hace PUT a `/actuadores/led` cuando la temperatura cruza el umbral | contra `npm run servidor` o contra otro ESP32 con `coap_server` |

En los dos: configurar el Wi-Fi en menuconfig (menú "Wi-Fi") y lo propio de cada ejemplo ("Ejemplo CoAP" o "Ejemplo CoAP cliente"). El componente `espressif/coap` (libcoap) se descarga en el primer build. Para el servidor también sirve `coap-client` de libcoap: `coap-client -m get -s 20 coap://<ip>/sensores/temp`.
