#!/usr/bin/env bash
# RabbitMQ 4: broker de los ejemplos AMQP (amqp/).
#   5672   AMQP 0-9-1 y AMQP 1.0 (nativo desde la 4.x)
#   15672  consola web: http://localhost:15672 (guest/guest)
#   1884   plugin MQTT (en 1884 para no chocar con EMQX); lo usa el ejemplo del puente
# El AMQPS (cifrado) iría en el 5671; no se usa en los ejemplos.
# Detener: docker stop adp-rabbitmq    Borrar: docker rm -f adp-rabbitmq
set -e
NOMBRE=adp-rabbitmq
DIR="$(cd "$(dirname "$0")" && pwd)"

if docker container inspect "$NOMBRE" >/dev/null 2>&1; then
  docker start "$NOMBRE"
else
  docker run -d --name "$NOMBRE" --hostname "$NOMBRE" \
    -p 5672:5672 -p 15672:15672 -p 1884:1883 \
    -v "$DIR/rabbitmq/enabled_plugins:/etc/rabbitmq/enabled_plugins:ro" \
    rabbitmq:4-management
fi
echo "RabbitMQ ($NOMBRE): AMQP en 5672, consola en http://localhost:15672 (guest/guest)"
