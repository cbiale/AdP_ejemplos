# Brokers

Cada broker tiene su script y se levanta por separado:

```bash
./iniciar_emqx.sh          # MQTT: ejemplos de mqtt/ y gateway de ble/
./iniciar_rabbitmq.sh      # AMQP: ejemplos de amqp/
./iniciar_borde_nube.sh    # AMQP: dos RabbitMQ (borde y nube) con federation y shovel
```

La primera vez crean los contenedores `adp-emqx` y `adp-rabbitmq`; las siguientes, solo los arrancan.

```bash
docker stop adp-emqx adp-rabbitmq     # detener (se pueden volver a arrancar con los scripts)
docker rm -f adp-emqx adp-rabbitmq    # borrar (pierden colas, retenidos y configuración)
docker stop adp-nube adp-borde        # lo mismo para el par borde/nube
docker rm -f adp-nube adp-borde
```

RabbitMQ tarda unos segundos en arrancar. No ejecutar `rabbitmqctl` ni `rabbitmq-diagnostics` con `docker exec` antes de que termine: lo harían como root, crearían el `.erlang.cookie` antes que el servidor y RabbitMQ ya no podría arrancar (en ese caso, `docker rm -f adp-rabbitmq` y volver a correr el script). Para saber cuándo está listo: `docker logs -f adp-rabbitmq` hasta ver "Server startup complete".

| Servicio | Puerto | Uso |
|---|---|---|
| EMQX | 1883 | MQTT |
| EMQX | 8083 | MQTT sobre WebSocket (`ws://localhost:8083/mqtt`) |
| EMQX | 18083 | dashboard: http://localhost:18083 (admin/public, pide cambiarla al entrar) |
| RabbitMQ | 5672 | AMQP 0-9-1 y AMQP 1.0 |
| RabbitMQ | 15672 | consola web: http://localhost:15672 (guest/guest) |
| RabbitMQ | 1884 | MQTT hacia RabbitMQ (ejemplo de puente en `amqp/`) |
| RabbitMQ nube | 5674 | AMQP del broker `adp-nube` |
| RabbitMQ nube | 15674 | consola: http://localhost:15674 (guest/guest) |
| RabbitMQ borde | 5675 | AMQP del broker `adp-borde` |
| RabbitMQ borde | 15675 | consola: http://localhost:15675 (guest/guest); en Admin están Federation Status y Shovel Status |

`iniciar_borde_nube.sh` crea la red Docker `adp-red`, donde el borde ve a la nube como `adp-nube`, y carga la topología de `borde-nube/nube.json` y `borde-nube/borde.json` con `rabbitmqctl import_definitions` una vez que cada nodo terminó de arrancar. La nube solo tiene exchanges y una cola; el upstream de federation, la policy y el shovel están todos en `borde.json`.

EMQX está configurado solo para laboratorio: acepta clientes anónimos y no aplica la regla por defecto que niega suscribirse a `#` y `$SYS/#` desde fuera del contenedor.

En el dashboard de EMQX se ven los clientes conectados, las suscripciones (incluidas las compartidas `$share`) y los mensajes retenidos; sirve para mostrar en clase lo que pasa del lado del broker.

Para probar desde la terminal sirven `mosquitto_pub` y `mosquitto_sub` (paquete `mosquitto-clients`, funcionan con cualquier broker) o [MQTTX](https://mqttx.app/).
