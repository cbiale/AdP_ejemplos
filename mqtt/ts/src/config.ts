// Configuración compartida por los ejemplos MQTT. Se cambia con variables de entorno.

// Broker MQTT: el EMQX de broker/iniciar_emqx.sh (MQTT en el puerto 1883).
// Para otro broker: MQTT_URL=mqtt://<host>:<puerto> npm run <ejemplo>
// (con el plugin MQTT de RabbitMQ: MQTT_URL=mqtt://guest:guest@localhost:1884)
export const MQTT_URL = process.env.MQTT_URL ?? "mqtt://localhost:1883";

// Espera ms milisegundos: await sleep(500)
export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
