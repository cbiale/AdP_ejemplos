// Dirección del broker MQTT (gateway). Se puede cambiar con la variable de entorno MQTT_URL.
export const MQTT_URL = process.env.MQTT_URL ?? "mqtt://localhost:1883";

// Pausa sin bloquear: devuelve una promesa que se resuelve a los ms milisegundos
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
