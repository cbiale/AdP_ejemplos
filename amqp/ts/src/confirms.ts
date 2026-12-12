// Publisher confirms y mandatory (diapositivas "Publicar y consumir" y "Confiabilidad
// de punta a punta").
//   - Confirm: el broker avisa (basic.ack) cuando ya se hizo cargo del mensaje.
//     Sin confirms, el productor no sabe si el mensaje llegó.
//   - mandatory: si el mensaje no llega a ninguna cola, el broker lo devuelve
//     (basic.return) en vez de descartarlo en silencio.
//
// Uso: npm run confirms
//
// Esperado:
//   lectura 1: confirmada por el broker (ack)
//   devuelto por el broker (basic.return): routing key cola-inexistente
//   lectura 2: confirmada por el broker (ack)
//   lectura 3: confirmada por el broker (ack)
//   todas las publicaciones confirmadas
// El mensaje devuelto también recibe su ack: el broker se hizo cargo, aunque no lo enrute.
//
// En Wireshark (filtro amqp): Confirm.Select al principio, un Basic.Ack por cada
// Basic.Publish y el Basic.Return antes del ack del mensaje sin destino.
import amqp from "amqplib";
import { AMQP_URL } from "./config.js";

const cola = "mediciones";

// 1. Conectarse al broker
const conexion = await amqp.connect(AMQP_URL);
// 2. Abrir un canal en modo confirm (createConfirmChannel en lugar de createChannel)
const canal = await conexion.createConfirmChannel();
// 3. Declarar la cola. exclusive: el broker la borra al cerrar la conexión,
//    así los mensajes de prueba no se acumulan entre corridas
await canal.assertQueue(cola, { exclusive: true });

// 4. Avisar cuando el broker devuelva un mensaje no ruteado (basic.return)
canal.on("return", (mensaje) => {
  console.log(`devuelto por el broker (basic.return): routing key ${mensaje.fields.routingKey}`);
});

// 5. Publicar con confirm: la función se llama cuando llega el ack (o el nack) del broker
for (let i = 1; i <= 3; i++) {
  canal.sendToQueue(cola, Buffer.from(`lectura ${i}`), { persistent: true }, (error) => {
    if (error) {
      console.log(`lectura ${i}: el broker NO la aceptó (nack)`);
    } else {
      console.log(`lectura ${i}: confirmada por el broker (ack)`);
    }
  });
}

// 6. Publicar con mandatory a una cola que no existe: vuelve con basic.return
canal.publish("", "cola-inexistente", Buffer.from("x"), { mandatory: true });

// 7. Esperar todas las confirmaciones pendientes y cerrar
await canal.waitForConfirms();
console.log("todas las publicaciones confirmadas");
await conexion.close();
