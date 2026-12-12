/*
 * Servidor GATT con ESP-IDF y NimBLE (rol periférico).
 *
 * Tabla de atributos (perfil del nodo de riego simplificado):
 *   Servicio 0x181A Environmental Sensing
 *     Característica 0x2A6E Temperatura   Read + Notify   sint16, 0,01 °C, little endian
 *   Servicio 0x180F Battery
 *     Característica 0x2A19 Nivel         Read + Notify   uint8, %
 *   Servicio propio 7a1c0000-5e3b-4c2d-9f1a-2b6c8d4e0f10
 *     Característica 7a1c0001-...  LED    Read + Write    uint8: 0 apagado, 1 encendido
 *       Descriptor 0x2901 (descripción para el usuario): "LED"
 *
 * Anuncio (ADV_IND, conectable): Flags + nombre + UUID 0x181A + potencia TX.
 * Scan response: el UUID de 128 bits del servicio propio (no entra en los 31 bytes).
 *
 * Diapositivas: "GATT: servicios y características", "Notificaciones e indicaciones" y
 * "Parámetros de conexión"; se usa en "Ejemplos en vivo: GATT y gateway".
 *
 * Uso: nombre del dispositivo y GPIO del LED en menuconfig ("Ejemplo BLE GATT"), y
 *      después idf.py build flash monitor. No necesita Wi-Fi.
 * Probar con nRF Connect, con ts/src/4-cliente-gatt.ts, con el gateway
 * ts/src/5-gateway-mqtt.ts o con la página web/ble.html (Web Bluetooth).
 * Un solo central a la vez: al conectarse uno, el nodo deja de anunciar.
 *
 * Esperado en el monitor (con npm run cliente; salida real con un ESP32; la dirección, la IP y los valores cambian con cada placa):
 *   ble_gatt: handles: temperatura 16, batería 20, LED 24
 *   ble_gatt: anunciando como "nodo1"
 *   ble_gatt: conectado: intervalo 45.00 ms, latencia 0, timeout 420 ms
 *   ble_gatt: MTU de ATT negociada: 256 bytes
 *   ble_gatt: CCCD del handle 16: notify=1 indicate=0
 *   ble_gatt: LED encendido (escritura de la conexión 0)
 *   ble_gatt: LED apagado (escritura de la conexión 0)
 *   ble_gatt: CCCD del handle 16: notify=0 indicate=0
 *   ble_gatt: desconectado (motivo 0x213); vuelvo a anunciar     <- 0x13: lo cortó el central
 * (los parámetros de conexión los elige el central: cambian con la PC)
 *
 * Temperatura y batería simuladas: reemplazar por el sensor y el ADC reales.
 */
#include <stdio.h>
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "esp_random.h"
#include "nvs_flash.h"
#include "driver/gpio.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "host/ble_hs.h"
#include "host/util/util.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"

static const char *TAG = "ble_gatt";

// UUID de 128 bits: NimBLE los escribe en little endian (al revés del texto)
static const ble_uuid128_t UUID_SVC_LED =
    BLE_UUID128_INIT(0x10, 0x0f, 0x4e, 0x8d, 0x6c, 0x2b, 0x1a, 0x9f,
                     0x2d, 0x4c, 0x3b, 0x5e, 0x00, 0x00, 0x1c, 0x7a);
static const ble_uuid128_t UUID_CHR_LED =
    BLE_UUID128_INIT(0x10, 0x0f, 0x4e, 0x8d, 0x6c, 0x2b, 0x1a, 0x9f,
                     0x2d, 0x4c, 0x3b, 0x5e, 0x01, 0x00, 0x1c, 0x7a);

// Valores que expone la tabla GATT
static int16_t temperatura = 2450; // centésimas de grado: 24,50 °C
static uint8_t bateria = 100;      // %
static uint8_t led = 0;            // 0 apagado, 1 encendido

// NimBLE completa estos handles al registrar la tabla
static uint16_t h_temp, h_bateria, h_led;
static uint8_t own_addr_type;      // pública o aleatoria: la elige on_sync

// Declarada acá porque on_gap la usa antes de su definición
static void anunciar(void);

/* ---------- Callbacks de acceso: el cliente lee o escribe un atributo ---------- */

/* Temperatura (0x2A6E): Read. Las notificaciones también pasan por acá: NimBLE
 * llama a esta función para obtener el valor que envía. */
static int acceso_temp(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg)
{
    // Lectura: el valor viaja en little endian, como todo en BLE
    uint8_t v[2] = {temperatura & 0xFF, (uint16_t)temperatura >> 8};
    // Agrega los bytes al mbuf (buffer de NimBLE) que lleva la respuesta;
    // si no hay memoria, el cliente recibe un Error Response de ATT
    return os_mbuf_append(ctxt->om, v, sizeof v) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

/* Nivel de batería (0x2A19): Read; también arma el valor de las notificaciones. */
static int acceso_bateria(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg)
{
    // Lectura: un solo byte con el porcentaje
    return os_mbuf_append(ctxt->om, &bateria, 1) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

/* LED (característica propia): Read y Write. */
static int acceso_led(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg)
{
    // La misma función atiende lecturas y escrituras: op dice cuál pidió el cliente
    switch (ctxt->op) {
    case BLE_GATT_ACCESS_OP_READ_CHR:
        return os_mbuf_append(ctxt->om, &led, 1) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
    case BLE_GATT_ACCESS_OP_WRITE_CHR: {
        // El valor escrito tiene que ocupar exactamente 1 byte
        if (OS_MBUF_PKTLEN(ctxt->om) != 1) {
            return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN; // vuelve como Error Response de ATT
        }
        uint8_t v;
        // Copia el valor del mbuf (puede venir en varios fragmentos) a una variable
        ble_hs_mbuf_to_flat(ctxt->om, &v, 1, NULL);
        led = v ? 1 : 0;
        // Refleja el estado en el pin del LED
        gpio_set_level(CONFIG_LED_GPIO, led);
        ESP_LOGI(TAG, "LED %s (escritura de la conexión %d)", led ? "encendido" : "apagado", conn);
        return 0; // con Write Request, NimBLE responde Write Response
    }
    default:
        return BLE_ATT_ERR_UNLIKELY;
    }
}

/* Descriptor 0x2901 (Characteristic User Description): texto fijo de solo lectura. */
static int acceso_descripcion(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg)
{
    // El texto llega en arg: es el campo .arg del descriptor en la tabla
    const char *txt = arg;
    return os_mbuf_append(ctxt->om, txt, strlen(txt)) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

/* ---------- Tabla GATT ---------- */

// Cada servicio declara sus características; NimBLE arma con esto la tabla de
// atributos (declaraciones, valores y descriptores) y les asigna los handles
static const struct ble_gatt_svc_def servicios[] = {
    {
        // Servicio primario: aparece en el descubrimiento de servicios
        .type = BLE_GATT_SVC_TYPE_PRIMARY,
        .uuid = BLE_UUID16_DECLARE(0x181A), // Environmental Sensing
        .characteristics = (struct ble_gatt_chr_def[]){
            {
                .uuid = BLE_UUID16_DECLARE(0x2A6E), // Temperature
                // Función que atiende las lecturas de este valor
                .access_cb = acceso_temp,
                // NOTIFY hace que NimBLE agregue el descriptor CCCD (0x2902)
                .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_NOTIFY,
                // NimBLE escribe acá el handle asignado al valor (para notificar)
                .val_handle = &h_temp,
            },
            {0}, // fin de la lista de características
        },
    },
    {
        .type = BLE_GATT_SVC_TYPE_PRIMARY,
        .uuid = BLE_UUID16_DECLARE(0x180F), // Battery
        .characteristics = (struct ble_gatt_chr_def[]){
            {
                .uuid = BLE_UUID16_DECLARE(0x2A19), // Battery Level
                .access_cb = acceso_bateria,
                .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_NOTIFY,
                .val_handle = &h_bateria,
            },
            {0},
        },
    },
    {
        .type = BLE_GATT_SVC_TYPE_PRIMARY,
        .uuid = &UUID_SVC_LED.u, // servicio propio: no existe en Assigned Numbers
        .characteristics = (struct ble_gatt_chr_def[]){
            {
                .uuid = &UUID_CHR_LED.u,
                .access_cb = acceso_led,
                .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_WRITE,
                .val_handle = &h_led,
                // Descriptores extra de la característica (el CCCD lo agrega NimBLE solo)
                .descriptors = (struct ble_gatt_dsc_def[]){
                    {
                        .uuid = BLE_UUID16_DECLARE(0x2901), // User Description
                        .att_flags = BLE_ATT_F_READ,
                        .access_cb = acceso_descripcion,
                        .arg = "LED",
                    },
                    {0},
                },
            },
            {0},
        },
    },
    {0}, // fin de la lista de servicios
};

/* ---------- Eventos de GAP ---------- */

// Todos los eventos de la conexión (y del anuncio) llegan acá
static int on_gap(struct ble_gap_event *ev, void *arg)
{
    struct ble_gap_conn_desc d;
    switch (ev->type) {
    case BLE_GAP_EVENT_CONNECT:
        if (ev->connect.status != 0) {
            ESP_LOGW(TAG, "falló la conexión (%d); vuelvo a anunciar", ev->connect.status);
            anunciar();
        // Busca el descriptor de la conexión: parámetros y direcciones de ambos lados
        } else if (ble_gap_conn_find(ev->connect.conn_handle, &d) == 0) {
            // Parámetros que fijó el central en el CONNECT_IND
            ESP_LOGI(TAG, "conectado: intervalo %.2f ms, latencia %d, timeout %d ms",
                     d.conn_itvl * 1.25, d.conn_latency, d.supervision_timeout * 10);
        }
        return 0;
    case BLE_GAP_EVENT_DISCONNECT:
        // Al conectarse se deja de anunciar: hay que volver a hacerlo
        ESP_LOGI(TAG, "desconectado (motivo 0x%03x); vuelvo a anunciar", ev->disconnect.reason);
        anunciar();
        return 0;
    case BLE_GAP_EVENT_CONN_UPDATE:
        // El central cambió los parámetros de la conexión
        if (ble_gap_conn_find(ev->conn_update.conn_handle, &d) == 0) {
            ESP_LOGI(TAG, "nuevos parámetros: intervalo %.2f ms", d.conn_itvl * 1.25);
        }
        return 0;
    case BLE_GAP_EVENT_MTU:
        ESP_LOGI(TAG, "MTU de ATT negociada: %d bytes", ev->mtu.value);
        return 0;
    case BLE_GAP_EVENT_SUBSCRIBE:
        // El cliente escribió el CCCD: 1 = notificaciones, 2 = indicaciones
        ESP_LOGI(TAG, "CCCD del handle %d: notify=%d indicate=%d", ev->subscribe.attr_handle,
                 ev->subscribe.cur_notify, ev->subscribe.cur_indicate);
        return 0;
    case BLE_GAP_EVENT_ADV_COMPLETE:
        // Terminó el anuncio: se vuelve a anunciar
        anunciar();
        return 0;
    default:
        return 0;
    }
}

/* Configura el anuncio y la scan response, y empieza a anunciar como conectable. */
static void anunciar(void)
{
    struct ble_hs_adv_fields f = {0};
    // El mismo nombre que expone la característica Device Name (0x2A00)
    const char *nombre = ble_svc_gap_device_name();
    f.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP; // 02 01 06
    f.name = (const uint8_t *)nombre;
    f.name_len = strlen(nombre);
    f.name_is_complete = 1;
    f.uuids16 = (ble_uuid16_t[]){BLE_UUID16_INIT(0x181A)};
    f.num_uuids16 = 1;
    f.uuids16_is_complete = 0; // hay más servicios: la lista no es completa
    f.tx_pwr_lvl_is_present = 1;
    // AUTO: NimBLE completa el campo con la potencia real de transmisión
    f.tx_pwr_lvl = BLE_HS_ADV_TX_PWR_LVL_AUTO;
    // Codifica los campos como estructuras largo-tipo-valor (máximo 31 bytes)
    int rc = ble_gap_adv_set_fields(&f);
    if (rc != 0) {
        ESP_LOGE(TAG, "ble_gap_adv_set_fields: %d", rc);
        return;
    }

    // El UUID de 128 bits va en la scan response (lo pide el escaneo activo)
    struct ble_hs_adv_fields r = {0};
    r.uuids128 = &UUID_SVC_LED;
    r.num_uuids128 = 1;
    r.uuids128_is_complete = 0;
    // Igual que antes, pero para la respuesta al SCAN_REQ
    rc = ble_gap_adv_rsp_set_fields(&r);
    if (rc != 0) {
        ESP_LOGE(TAG, "ble_gap_adv_rsp_set_fields: %d", rc);
        return;
    }

    struct ble_gap_adv_params p = {
        .conn_mode = BLE_GAP_CONN_MODE_UND, // conectable no dirigido: ADV_IND
        .disc_mode = BLE_GAP_DISC_MODE_GEN,
        // Intervalo entre anuncios: el controlador elige entre 100 y 150 ms
        .itvl_min = BLE_GAP_ADV_ITVL_MS(100),
        .itvl_max = BLE_GAP_ADV_ITVL_MS(150),
    };
    // Empieza a anunciar sin límite de tiempo; los eventos (conexión, MTU,
    // suscripciones, desconexión) van a on_gap
    rc = ble_gap_adv_start(own_addr_type, NULL, BLE_HS_FOREVER, &p, on_gap, NULL);
    if (rc != 0) {
        ESP_LOGE(TAG, "ble_gap_adv_start: %d", rc);
        return;
    }
    ESP_LOGI(TAG, "anunciando como \"%s\"", nombre);
}

/* ---------- Sensado periódico ---------- */

/* Tarea del sensor: cada 2 s cambia la temperatura y notifica; cada ~60 s, la batería. */
static void tarea_sensor(void *arg)
{
    for (int n = 0;; n++) {
        // Una medición cada 2 s
        vTaskDelay(pdMS_TO_TICKS(2000));
        // Temperatura simulada que varía de a poco
        temperatura += (int16_t)(esp_random() % 41) - 20;
        if (temperatura < 1500 || temperatura > 3500) temperatura = 2450;
        // Avisa a los clientes suscriptos (los que escribieron el CCCD).
        // Si nadie está suscripto, no transmite nada.
        ble_gatts_chr_updated(h_temp);

        // Cada 30 mediciones (~60 s) la batería baja 1 % y se notifica
        if (n % 30 == 29 && bateria > 5) {
            bateria--;
            ble_gatts_chr_updated(h_bateria);
        }
    }
}

/* ---------- Arranque de la pila ---------- */

/* Host y controlador sincronizados: elige la dirección propia y empieza a anunciar. */
static void on_sync(void)
{
    // Dirección: pública si el chip la tiene; si no, aleatoria estática
    ble_hs_util_ensure_addr(0);
    // Elige el tipo de dirección propia que se usa al anunciar
    ble_hs_id_infer_auto(0, &own_addr_type);
    // Los handles ya están asignados: son los que ve el cliente al descubrir
    ESP_LOGI(TAG, "handles: temperatura %d, batería %d, LED %d", h_temp, h_bateria, h_led);
    anunciar();
}

/* La pila se reinició (por ejemplo, por un error del controlador). */
static void on_reset(int reason)
{
    // Host y controlador perdieron la sincronización; al recuperarla se llama on_sync
    ESP_LOGW(TAG, "la pila se reinició, motivo %d", reason);
}

/* Tarea del host NimBLE: corre el bucle de eventos de la pila. */
static void host_task(void *param)
{
    // Tarea del host NimBLE: procesa los eventos de la pila
    nimble_port_run(); // vuelve solo con nimble_port_stop()
    nimble_port_freertos_deinit();
}

/* Punto de entrada: NVS, LED, pila NimBLE, servicios GAP/GATT, la tabla propia y la
 * tarea del sensor. El anuncio arranca en on_sync. */
void app_main(void)
{
    // NVS: el controlador BLE guarda ahí la calibración de RF.
    // Si está llena o tiene un formato viejo, se borra y se vuelve a inicializar
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);

    // Pin del LED como salida
    gpio_reset_pin(CONFIG_LED_GPIO);
    gpio_set_direction(CONFIG_LED_GPIO, GPIO_MODE_OUTPUT);

    // Inicializa controlador + HCI + host
    ESP_ERROR_CHECK(nimble_port_init());
    // Se llama cuando host y controlador están listos
    ble_hs_cfg.sync_cb = on_sync;
    ble_hs_cfg.reset_cb = on_reset;

    // Servicios obligatorios de GAP (0x1800) y GATT (0x1801)
    ble_svc_gap_init();
    ble_svc_gatt_init();
    ble_svc_gap_device_name_set(CONFIG_NOMBRE_DISPOSITIVO);

    // Calcula cuánta memoria necesita la tabla de atributos
    ESP_ERROR_CHECK(ble_gatts_count_cfg(servicios));
    // Registra la tabla; los handles quedan asignados cuando arranca la pila (on_sync)
    ESP_ERROR_CHECK(ble_gatts_add_svcs(servicios));

    // Lanza la tarea del host NimBLE
    nimble_port_freertos_init(host_task);
    // Sensado en su propia tarea
    xTaskCreate(tarea_sensor, "sensor", 3072, NULL, 5, NULL);
}
