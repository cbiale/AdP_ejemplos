# AMQP

Ejemplos de la clase de AMQP, con los mismos casos de las diapositivas. Cada ejemplo está en su carpeta de `ts/src/` y separa los roles en programas distintos (productor y consumidor, emisor y receptor), que se corren en terminales distintas y no se conocen entre sí.

```bash
cd ts && npm install             # una sola vez para todos los ejemplos
../../broker/iniciar_rabbitmq.sh # RabbitMQ (salvo "entre pares" y "borde y nube")
```

Consola web de RabbitMQ: http://localhost:15672 (guest/guest). Ahí se ven los exchanges, las colas, los bindings y los mensajes en espera.

## AMQP 0-9-1: tipos de exchange

En los cinco ejemplos se levantan **primero los consumidores** (uno por terminal) y **después el productor**. Si el productor publica cuando todavía no hay ninguna cola ligada, el exchange descarta el mensaje: se puede comprobar corriendo el productor sin ningún consumidor.

| Ejemplo | Consumidores (una terminal cada uno) | Productor | Qué se ve |
|---|---|---|---|
| `default/` | `npm run default:consumidor` | `npm run default:productor` | `publish("", "comandos.riego")` y `sendToQueue("comandos.riego")` llegan a la misma cola; a `cola-que-no-existe` no llega a nadie |
| `direct/` | `npm run direct:consumidor -- guardia`<br>`… -- registro`<br>`… -- tablero` | `npm run direct:productor` | `critica` → guardia y registro; `leve` → registro y tablero; `info` → nadie |
| `fanout/` | `npm run fanout:consumidor -- gateway1`<br>`… -- gateway2`<br>`… -- dashboard` | `npm run fanout:productor` | las tres reciben una copia |
| `topic/` | `npm run topic:consumidor -- temperaturas`<br>`… -- auditoria.planta1`<br>`… -- mantenimiento` | `npm run topic:productor` | `planta1.linea2.temp` → temperaturas y auditoría; `planta1.linea3.vibracion` → mantenimiento y auditoría; `planta2.linea1.temp` → nadie |
| `headers/` | `npm run headers:consumidor -- lote1`<br>`… -- alertas`<br>`… -- temp.o.lote2` | `npm run headers:productor` | `tipo=temp, lote=1` → lote1 y temp.o.lote2; `tipo=hum, lote=2` → alertas y temp.o.lote2 |

Para probar:
- **Dos consumidores sobre la misma cola** (por ejemplo, `direct:consumidor -- guardia` en dos terminales): compiten y cada mensaje lo recibe uno solo. **Colas distintas con el mismo binding** (guardia y registro con `critica`): cada cola recibe una copia.
- Cortar un consumidor con Ctrl+C y volver a correr el productor: la cola sigue existiendo (es durable) y los mensajes esperan ahí hasta que el consumidor vuelve.

## AMQP 0-9-1: patrones

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `work/` | `npm run work:trabajador -- rapido 100` y `npm run work:trabajador -- lento 400` (dos terminales), después `npm run work:productor` | cola de trabajo con `prefetch(1)`: el rápido hace más tareas que el lento y la tarea 5 se rechaza con `nack` |
| `confirms.ts` | `npm run confirms` | publisher confirms: el broker confirma cada lectura (`basic.ack`), y el mensaje con `mandatory` a una cola inexistente vuelve con `basic.return` |
| `rpc/` | `npm run rpc:servidor`, después `npm run rpc:cliente -- 23.5` | pedido y respuesta con `reply_to` y `correlation_id` (Direct Reply-To de RabbitMQ) |
| `puente-mqtt/` | `npm run puente:backend`, después `npm run puente:dispositivo -- lote1` (otra terminal) | un dispositivo publica por MQTT y el backend consume por AMQP |

**Puente MQTT → AMQP**: el plugin MQTT de RabbitMQ (puerto 1884) publica cada mensaje en `amq.topic` y cambia `/` por `.` en el tópico. El dispositivo (`puente-mqtt/dispositivo.ts`) es un cliente MQTT común y el backend (`puente-mqtt/backend.ts`) es un consumidor AMQP común: ninguno de los dos sabe qué protocolo usa el otro.
- El dispositivo publica `campo/lote1/temp` cada segundo y le llega al backend con la routing key `campo.lote1.temp`.
- Cada tres lecturas publica también `campo/lote1/hum`, que no coincide con el binding `campo.*.temp`: el backend no la recibe.
- Con un segundo dispositivo (`npm run puente:dispositivo -- lote2`) llegan las lecturas de los dos lotes a la misma cola.

El dispositivo se conecta a `mqtt://guest:guest@localhost:1884`; se cambia con la variable `MQTT_URL`.

## AMQP 1.0 (rhea)

En AMQP 1.0 no hay roles fijos de cliente y broker: un broker es un participante más. Los dos ejemplos usan **el mismo emisor**, salvo el bloque de conexión: el emisor no sabe si del otro lado hay un broker o un par. Se puede comprobar con `diff src/amqp10/emisor.ts src/pares/emisor.ts`.

| | `amqp10/`: contra RabbitMQ | `pares/`: entre pares, sin broker |
|---|---|---|
| Se conecta a | RabbitMQ (5672), cola `/queues/temperaturas` | el receptor, que escucha en tcp/5673 |
| ¿Tienen que correr a la vez? | No: los mensajes esperan en la cola del broker | Sí: sin receptor no hay a quién enviar |
| Quién da el crédito al emisor | RabbitMQ (no se frena aunque no haya receptor) | el receptor, de a 2 y cada 2 s: el emisor muestra "sin crédito, espero" |
| Cómo se corre | `npm run amqp10:emisor` y `npm run amqp10:receptor`, en cualquier orden | `npm run pares:receptor`, después `npm run pares:emisor` |

- `amqp10/` usa la cola `temperaturas`, que se crea con `npm run topic:consumidor -- temperaturas`. Cortar ese consumidor antes, porque si no compite por los mensajes. Además, un consumidor 0-9-1 ve el cuerpo AMQP 1.0 codificado (`Sw…lectura 1`): el formato del mensaje no es el mismo.
- El control de crédito se muestra en `pares/`. Contra RabbitMQ 4, el crédito a mano con rhea 3.0 no funciona bien: rhea no toma el `initial-delivery-count` que manda RabbitMQ en el `attach` y el broker termina entregando de más. Por eso `amqp10/receptor.ts` deja que rhea maneje el crédito solo.
- **Con Wireshark** se ve cada `flow` del receptor que repone el crédito (ver "Wireshark").

## Federation y shovel: borde y nube

El ejemplo de las diapositivas con dos RabbitMQ independientes en la misma PC:

```bash
../../broker/iniciar_borde_nube.sh # adp-nube (5674, consola 15674) y adp-borde (5675, consola 15675)
```

- **Configuración, de la nube al borde (federation):** el borde federa los exchanges `edge.cfg.all` (fanout) y `edge.cfg.target` (topic). Lo que se publica en la nube aparece en el borde y llega a `edge.cfg.queue`, ligada a todo `edge.cfg.all` y a `edge.config.001` de `edge.cfg.target`.
- **Datos, del borde a la nube (shovel):** `edge.data` del borde copia todo a la cola `edge.data.salida`, y el shovel `edge.cloud.shovel` la vacía hacia el exchange `edge.data` de la nube, que lo deja en `edge.data.queue`.
- **Todo se configura en el borde** (`broker/borde-nube/borde.json`): el upstream `edge.cloud.federation`, la policy `edge.cloud.policy` (exchanges `^edge\.cfg\.`) y el shovel. Los cuatro programas son productores y consumidores comunes contra su broker: no saben nada de la distribución.

| Ejemplo | Cómo se corre | Qué se ve |
|---|---|---|
| `borde-config.ts` y `nube-config.ts` | `npm run borde:config`, después `npm run nube:config` (otra terminal) | la nube publica una configuración general (`edge.cfg.all`) y dos dirigidas (`edge.config.001` y `edge.config.002`): al borde solo le llegan la general y la 001 (federation) |
| `nube-datos.ts` y `borde-datos.ts` | `npm run nube:datos`, después `npm run borde:datos` (otra terminal) | el borde publica 5 lecturas en `edge.data` y la nube las recibe en `edge.data.queue` (shovel) |

Para probar:
- En la consola del borde (http://localhost:15675), **Admin → Federation Status** y **Admin → Shovel Status** muestran los enlaces en `running`. En la consola de la nube aparecen las colas `federation: edge.cfg.* -> rabbit@adp-borde`: las crea el borde en la nube para recibir.
- **Cortar el enlace:**
  ```bash
  docker network disconnect adp-red adp-nube
  npm run borde:datos                          # se confirman: quedan guardados en el borde
  ```
  En la consola del borde, los mensajes esperan en `edge.data.salida`. Al reconectar (`docker network connect adp-red adp-nube`), el shovel los entrega y `npm run nube:datos` los muestra. Mientras la nube está desconectada tampoco responde en localhost (5674 y 15674).
- **Por qué hay una cola de salida:** un shovel puede tomar directamente de un exchange, pero entonces usa una cola temporal y, si se corta el enlace, se pueden perder mensajes. Con una cola durable en el borde, los datos esperan hasta que vuelva el enlace.

## Wireshark

Con el filtro `amqp` (puerto 5672, interfaz loopback) se ve:
- en 0-9-1, la apertura (`Connection.Start`/`Tune`/`Open`, `Channel.Open`), las declaraciones (`Exchange.Declare`, `Queue.Declare`, `Queue.Bind`) y cada `Basic.Publish` con su exchange y routing key, seguido del contenido (header y body);
- en `confirms.ts`, `Confirm.Select`, un `Basic.Ack` por publicación y el `Basic.Return` del mensaje sin destino;
- en `rpc/`, las propiedades `reply-to` y `correlation-id` del pedido y de la respuesta;
- en AMQP 1.0, las performativas `open`, `begin`, `attach`, `flow`, `transfer` y `disposition`. Para `pares/` (tcp/5673) y el plugin MQTT (tcp/1884) hay que usar "Decode As...".

## Variables de entorno

`AMQP_URL` (RabbitMQ 0-9-1), `AMQP10_HOST`, `AMQP10_PARES_HOST`, `AMQP10_PARES_PORT`, `AMQP_NUBE_URL` y `AMQP_BORDE_URL`. Los valores por defecto están en `ts/src/config.ts`.
