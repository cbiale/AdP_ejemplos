/*
 * Sensor MQTT con ESP-IDF (componente esp-mqtt, incluido en ESP-IDF):
 *  - presencia con LWT + mensaje retenido ("online"/"offline") en campo/<id>/estado
 *  - telemetría con QoS 0 cada 2 s en campo/<id>/temp
 *  - un evento JSON con QoS 1 cada 10 s en campo/<id>/eventos
 *  - suscripción a campo/<id>/cmd/led para prender/apagar un LED ("on" u otro valor)
 *
 * Diapositivas: "Última voluntad y testamento", "Mensajes retenidos", "Calidad de
 * servicio" y "Persistencia de sesión y encolamiento".
 *
 * Es el mismo dispositivo que sensor.ts, en C: se prueba con el monitor de TypeScript
 * (npm run monitor) y con el backend (npm run backend). El LED se prende con
 *   mosquitto_pub -t campo/lote1/cmd/led -m on
 *
 * Uso: configurar en menuconfig el Wi-Fi (menú "Wi-Fi") y, en "Ejemplo MQTT", la URI
 *      del broker con la IP de la PC (no localhost: para el ESP32, localhost es él
 *      mismo), el id del sensor y el GPIO. Después idf.py build flash monitor.
 *
 * Esperado en el monitor (salida real con un ESP32; la dirección, la IP y los valores cambian con cada placa):
 *   wifi: IP 192.168.1.167
 *   mqtt_sensor: CONNACK, session_present=1       <- 0 la primera vez (el broker no tenía sesión)
 *   mqtt_sensor: publicación confirmada msg_id=51950   <- el PUBACK del "online"
 *   mqtt_sensor: SUBACK msg_id=32927
 *   mqtt_sensor: evento 5 enviado con QoS 1 (msg_id=15381)
 *   mqtt_sensor: publicación confirmada msg_id=15381   <- el PUBACK del evento
 *   mqtt_sensor: campo/lote1/cmd/led = on          <- después del mosquitto_pub
 * Las temperaturas (QoS 0) no generan líneas acá: se ven con npm run monitor.
 *
 * En Wireshark (filtro mqtt, en la interfaz de la red de la PC): el CONNECT con el
 * Will y Clean Session = 0, y cada evento como PUBLISH + PUBACK.
 */
#include <stdio.h>
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_event.h"
#include "esp_netif.h"
#include "nvs_flash.h"
#include "driver/gpio.h"
#include "mqtt_client.h"
#include "wifi.h"

static const char *TAG = "mqtt_sensor";
// Prefijo de los topics de este sensor: "campo/" + id de menuconfig (concatenación
// de literales en tiempo de compilación)
#define BASE "campo/" CONFIG_SENSOR_ID

static esp_mqtt_client_handle_t client;
// La tarea de telemetría solo publica con la conexión establecida (lo marca el manejador)
static volatile bool conectado = false;

/* Manejador de eventos de esp-mqtt. La biblioteca corre su propia tarea: envía y
 * recibe los paquetes MQTT, reconecta sola y avisa lo que pasa con un evento. Cada
 * evento corresponde a un paquete (o a un problema) del protocolo; los datos del
 * evento llegan en esp_mqtt_event_handle_t. */
static void on_mqtt_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    esp_mqtt_event_handle_t ev = data;
    switch ((esp_mqtt_event_id_t)id) {
    case MQTT_EVENT_CONNECTED:
        // Llegó el CONNACK. session_present: el broker tenía guardada la sesión de
        // este Client ID (con sesión persistente y una reconexión dentro del plazo)
        ESP_LOGI(TAG, "CONNACK, session_present=%d", ev->session_present);
        conectado = true;
        // Presencia: "online" retenido (QoS 1, retain 1). Pisa el "offline" que haya
        // dejado el Will, y un suscriptor nuevo conoce el estado al instante
        esp_mqtt_client_publish(client, BASE "/estado", "online", 0, 1, 1);
        // Comandos para el LED. Se renueva en cada conexión por si la sesión venció
        esp_mqtt_client_subscribe(client, BASE "/cmd/led", 1);
        break;
    case MQTT_EVENT_DISCONNECTED:
        // Se cortó la conexión TCP o el broker la cerró; esp-mqtt reintenta solo
        ESP_LOGW(TAG, "desconectado; esp-mqtt reintenta solo");
        conectado = false;
        break;
    case MQTT_EVENT_SUBSCRIBED:
        // Llegó el SUBACK; msg_id es el Packet Identifier del SUBSCRIBE
        ESP_LOGI(TAG, "SUBACK msg_id=%d", ev->msg_id);
        break;
    case MQTT_EVENT_PUBLISHED: // llega con el PUBACK (QoS 1) o PUBCOMP (QoS 2); QoS 0 no lo genera
        ESP_LOGI(TAG, "publicación confirmada msg_id=%d", ev->msg_id);
        break;
    case MQTT_EVENT_DATA: {
        // Llegó un PUBLISH de una suscripción (acá, solo cmd/led).
        // topic y data NO terminan en '\0': son punteros al buffer de recepción, por
        // eso se imprimen con %.*s y se comparan con las longitudes
        ESP_LOGI(TAG, "%.*s = %.*s", ev->topic_len, ev->topic, ev->data_len, ev->data);
        bool on = ev->data_len == 2 && strncmp(ev->data, "on", 2) == 0;
        gpio_set_level(CONFIG_LED_GPIO, on);
        break;
    }
    case MQTT_EVENT_ERROR:
        // Error de transporte (TCP, TLS) o un CONNACK de rechazo; el detalle está en
        // ev->error_handle
        ESP_LOGE(TAG, "error de transporte o protocolo");
        break;
    default:
        break;
    }
}

/* Tarea de telemetría: cada 2 s publica la temperatura con QoS 0 y cada 5 muestras
 * (10 s) un evento JSON con QoS 1. */
static void tarea_telemetria(void *arg)
{
    char buf[96];
    for (int n = 1;; n++) {
        vTaskDelay(pdMS_TO_TICKS(2000));
        if (!conectado) continue;

        // Temperatura simulada (reemplazar por la lectura del sensor real)
        float temp = 20.0f + (esp_random() % 500) / 100.0f;
        snprintf(buf, sizeof buf, "%.1f", temp);
        // QoS 0: perder una muestra no importa, llega otra a los 2 s.
        // enqueue deja el mensaje en la cola de esp-mqtt y vuelve enseguida: la tarea
        // no se bloquea esperando la red. Argumentos: topic, datos, largo (0 = strlen),
        // QoS, retain y store. store = true es obligatorio con QoS 0: con false,
        // enqueue solo encola QoS 1 y 2, y la temperatura nunca se enviaría
        esp_mqtt_client_enqueue(client, BASE "/temp", buf, 0, 0, 0, true);

        if (n % 5 == 0) {
            snprintf(buf, sizeof buf, "{\"tipo\":\"resumen\",\"n\":%d,\"temp\":%.1f}", n, temp);
            // QoS 1: el evento no se puede perder. publish lo envía desde esta tarea y
            // devuelve el msg_id; la confirmación llega después como MQTT_EVENT_PUBLISHED.
            // Argumentos: topic, datos, largo (0 = strlen), QoS 1, retain 0
            int id = esp_mqtt_client_publish(client, BASE "/eventos", buf, 0, 1, 0);
            ESP_LOGI(TAG, "evento %d enviado con QoS 1 (msg_id=%d)", n, id);
        }
    }
}

void app_main(void)
{
    // NVS: el driver de Wi-Fi guarda ahí su calibración
    ESP_ERROR_CHECK(nvs_flash_init());
    // Pila TCP/IP (lwIP) y bucle de eventos del sistema
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    wifi_conectar(); // Wi-Fi de menuconfig; espera la IP (ver wifi.c)

    // LED del comando cmd/led como salida
    gpio_reset_pin(CONFIG_LED_GPIO);
    gpio_set_direction(CONFIG_LED_GPIO, GPIO_MODE_OUTPUT);

    // Configuración del cliente: todo lo que viaja en el CONNECT
    const esp_mqtt_client_config_t cfg = {
        // mqtt://<ip>:1883 (o mqtts:// para TLS, con certificado)
        .broker.address.uri = CONFIG_BROKER_URI,
        // Client ID estable: el broker asocia la sesión a este ID
        .credentials.client_id = "esp32-" CONFIG_SENSOR_ID,
        // Con RabbitMQ: .credentials.username = "guest", .credentials.authentication.password = "guest",
        .session = {
            // Keep Alive: segundos máximos sin paquetes; esp-mqtt manda PINGREQ solo
            .keepalive = 30,
            // Clean Session = 0: sesión persistente (esp-mqtt habla MQTT 3.1.1 por defecto)
            .disable_clean_session = true,
            // Will (LWT): el broker lo publica si el ESP32 se cae sin DISCONNECT
            // (corte de energía, de Wi-Fi o keep alive vencido)
            .last_will = {
                .topic = BASE "/estado",
                .msg = "offline",
                .qos = 1,    // que el "offline" no se pierda
                .retain = 1, // que lo vea también quien se suscriba después
            },
        },
    };
    // Crear el cliente (todavía no se conecta)
    client = esp_mqtt_client_init(&cfg);
    // Recibir todos los eventos del cliente en on_mqtt_event
    esp_mqtt_client_register_event(client, ESP_EVENT_ANY_ID, on_mqtt_event, NULL);
    // Arrancar la tarea de esp-mqtt: conecta (CONNECT/CONNACK) y reconecta sola
    ESP_ERROR_CHECK(esp_mqtt_client_start(client));

    // Telemetría en su propia tarea (4 KB de pila, prioridad 5)
    xTaskCreate(tarea_telemetria, "telemetria", 4096, NULL, 5, NULL);
}
