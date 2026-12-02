#!/usr/bin/env bash
# Dos RabbitMQ 4 independientes para el ejemplo de federation y shovel (amqp/):
#   adp-nube    AMQP en 5674, consola http://localhost:15674 (guest/guest)
#   adp-borde   AMQP en 5675, consola http://localhost:15675 (guest/guest)
# Se ven entre sí por la red Docker adp-red (el borde llega a la nube como amqp://adp-nube).
# La topología se carga de borde-nube/nube.json y borde-nube/borde.json. Toda la
# distribución (upstream de federation, policy y shovel) está en el borde: la nube no cambia.
# Detener: docker stop adp-nube adp-borde    Borrar: docker rm -f adp-nube adp-borde
set -e
DIR="$(cd "$(dirname "$0")" && pwd)/borde-nube"
RED=adp-red

docker network inspect "$RED" >/dev/null 2>&1 || docker network create "$RED" >/dev/null

# arrancar <contenedor> <puerto AMQP> <puerto consola> <definiciones>
arrancar() {
  local nombre=$1 amqp=$2 consola=$3 defs=$4
  # Cuántas veces arrancó antes: hay que esperar un "Server startup complete" nuevo
  local antes
  antes=$(docker logs "$nombre" 2>&1 | grep -c 'Server startup complete' || true)
  if docker container inspect "$nombre" >/dev/null 2>&1; then
    docker start "$nombre" >/dev/null
  else
    docker run -d --name "$nombre" --hostname "$nombre" --network "$RED" \
      -p "$amqp":5672 -p "$consola":15672 \
      -v "$DIR/enabled_plugins:/etc/rabbitmq/enabled_plugins:ro" \
      -v "$DIR/$defs:/etc/rabbitmq/definiciones.json:ro" \
      rabbitmq:4-management >/dev/null
  fi
  echo -n "esperando a $nombre"
  until [ "$(docker logs "$nombre" 2>&1 | grep -c 'Server startup complete' || true)" -gt "$antes" ]; do
    echo -n "."; sleep 2
  done
  echo
  # Recién con el servidor arriba: crea exchanges, colas, bindings, federation y shovel
  # (si ya existen, no cambia nada)
  docker exec "$nombre" rabbitmqctl -q import_definitions /etc/rabbitmq/definiciones.json
  echo "$nombre: AMQP en $amqp, consola en http://localhost:$consola (guest/guest)"
}

arrancar adp-nube 5674 15674 nube.json
arrancar adp-borde 5675 15675 borde.json
