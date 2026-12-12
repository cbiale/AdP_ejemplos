// Borde y nube (diapositivas "Cluster, federation y shovel en RabbitMQ" y "Ejemplo:
// borde y nube"): la nube publica configuración.
// Es un productor común contra el broker de la nube. Que la configuración llegue
// al borde lo resuelve la FEDERATION, configurada en el borde: acá no se ve.
//
// Uso: ../../broker/iniciar_borde_nube.sh (una vez), npm run borde:config en otra
//      terminal y después npm run nube:config
//
// Esperado:
//   publica en edge.cfg.all: {"periodo":30}
//   publica en edge.cfg.target con edge.config.001: {"umbral":25}
//   publica en edge.cfg.target con edge.config.002: {"umbral":40}
//
// Esperado en npm run borde:config: llegan la general y la de edge.config.001;
// la de edge.config.002 no, porque este borde solo ligó la 001.
import amqp from "amqplib";
import { AMQP_NUBE_URL } from "../config.js";

// 1. Conectarse al broker de la nube
const conexion = await amqp.connect(AMQP_NUBE_URL);
// 2. Abrir un canal en modo confirm: sabremos que la nube recibió todo
const canal = await conexion.createConfirmChannel();

// 3. Configuración general: edge.cfg.all es fanout, le llega a todos los bordes
canal.publish("edge.cfg.all", "", Buffer.from('{"periodo":30}'));
console.log('publica en edge.cfg.all: {"periodo":30}');

// 4. Configuración dirigida: edge.cfg.target es topic, le llega al borde que ligó esa clave
canal.publish("edge.cfg.target", "edge.config.001", Buffer.from('{"umbral":25}'));
console.log('publica en edge.cfg.target con edge.config.001: {"umbral":25}');

canal.publish("edge.cfg.target", "edge.config.002", Buffer.from('{"umbral":40}'));
console.log('publica en edge.cfg.target con edge.config.002: {"umbral":40}');

// 5. Esperar las confirmaciones y cerrar
await canal.waitForConfirms();
await conexion.close();
