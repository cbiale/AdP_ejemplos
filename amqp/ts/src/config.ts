// Direcciones de los brokers. Se pueden cambiar con variables de entorno.

// RabbitMQ de los ejemplos 0-9-1 (broker/iniciar_rabbitmq.sh)
export const AMQP_URL = process.env.AMQP_URL ?? "amqp://guest:guest@localhost:5672";

// El mismo RabbitMQ por MQTT (plugin en el puerto 1884), para el dispositivo del puente
export const MQTT_URL = process.env.MQTT_URL ?? "mqtt://guest:guest@localhost:1884";

// El mismo RabbitMQ, para los ejemplos de AMQP 1.0 (rhea)
export const AMQP10_HOST = process.env.AMQP10_HOST ?? "localhost";

// AMQP 1.0 entre pares: dónde escucha el receptor
export const PARES_HOST = process.env.AMQP10_PARES_HOST ?? "localhost";
export const PARES_PUERTO = Number(process.env.AMQP10_PARES_PORT ?? 5673);

// Borde y nube (broker/iniciar_borde_nube.sh)
export const AMQP_NUBE_URL = process.env.AMQP_NUBE_URL ?? "amqp://guest:guest@localhost:5674";
export const AMQP_BORDE_URL = process.env.AMQP_BORDE_URL ?? "amqp://guest:guest@localhost:5675";

// Espera ms milisegundos: await sleep(500)
export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
