#!/usr/bin/env bash
# EMQX: broker de los ejemplos MQTT (mqtt/) y del gateway BLE (ble/).
#   1883   MQTT
#   8083   MQTT sobre WebSocket (ws://localhost:8083/mqtt)
#   18083  dashboard: http://localhost:18083 (admin/public, pide cambiarla al entrar)
# Solo para laboratorio: acepta clientes anónimos (EMQX lo hace si no se configura
# autenticación) y no aplica la regla por defecto que niega suscribirse a "#" y "$SYS/#"
# desde fuera del contenedor.
# Detener: docker stop adp-emqx    Borrar: docker rm -f adp-emqx
set -e
NOMBRE=adp-emqx

if docker container inspect "$NOMBRE" >/dev/null 2>&1; then
  docker start "$NOMBRE"
else
  docker run -d --name "$NOMBRE" \
    -p 1883:1883 -p 8083:8083 -p 18083:18083 \
    -e EMQX_AUTHORIZATION__NO_MATCH=allow \
    -e 'EMQX_AUTHORIZATION__SOURCES=[]' \
    emqx/emqx:5.8
fi
echo "EMQX ($NOMBRE): MQTT en 1883, dashboard en http://localhost:18083"
