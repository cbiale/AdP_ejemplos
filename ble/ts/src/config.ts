// Configuración compartida por los ejemplos BLE. Se cambia con variables de entorno.
// Broker MQTT del gateway (5-gateway-mqtt.ts): el EMQX de broker/iniciar_emqx.sh.
// Para otro broker: MQTT_URL=mqtt://<host>:<puerto> npm run gateway
// (el nombre del nodo, BLE_NOMBRE, está en comun.ts)
export const MQTT_URL = process.env.MQTT_URL ?? "mqtt://localhost:1883";
// Espera ms milisegundos: await sleep(500)
export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
