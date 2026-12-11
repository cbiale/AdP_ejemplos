/*
 * Beacon Eddystone con ESP-IDF y NimBLE (rol broadcaster).
 *
 *  - Anuncios no conectables (ADV_NONCONN_IND) cada 100 ms en los canales 37, 38 y 39.
 *  - Alterna dos frames: TLM (telemetría) durante 8 s y UID (identidad) durante 2 s.
 *  - Arma los bytes del anuncio a mano (estructuras AD: largo, tipo y datos):
 *
 *      02 01 06                 Flags: LE General Discoverable, sin BR/EDR
 *      03 03 AA FE              lista completa de UUID de 16 bits: 0xFEAA (Eddystone)
 *      11 16 AA FE 20 00 ...    Service Data de 0xFEAA con el frame TLM
 *
 * Se lee con ts/src/3-observer-tlm.ts o con nRF Connect.
 * La batería y la temperatura son simuladas: reemplazar por el ADC y el sensor reales.
 */
#include <stdio.h>
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "nvs_flash.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "host/ble_hs.h"
#include "host/util/util.h"

static const char *TAG = "ble_beacon";

#define INTERVALO_MS   100   // intervalo de advertising (20 ms a 10,24 s)
#define TX_POWER_0M    (-18) // potencia medida a 0 m: la de 1 m + 41 dB (calibrar)

// Identidad del frame UID: espacio de nombres (10 B) e instancia (6 B)
static const uint8_t UID_NAMESPACE[10] = {0x4e, 0x2a, 0x8c, 0x11, 0x0b, 0x6f, 0x3d, 0x59, 0xa0, 0x12};
static const uint8_t UID_INSTANCIA[6] = {0x00, 0x00, 0x00, 0x00, 0x00, CONFIG_BEACON_INSTANCIA};

static uint8_t own_addr_type;
static uint32_t anuncios_estimados = 0; // contador de PDU que informa el TLM

/* Encabezado común: Flags + lista de UUID con 0xFEAA. Devuelve los bytes escritos. */
static int encabezado(uint8_t *p)
{
    const uint8_t h[] = {
        0x02, 0x01, 0x06,       // largo 2, tipo 0x01 Flags, valor 0x06
        0x03, 0x03, 0xAA, 0xFE, // largo 3, tipo 0x03, UUID 0xFEAA en little endian
    };
    // Copia los 7 bytes al comienzo del anuncio
    memcpy(p, h, sizeof h);
    return sizeof h;
}

/* Frame TLM: los campos del TLM van en big endian (a diferencia del UUID). */
static int armar_tlm(uint8_t *buf)
{
    int n = encabezado(buf);
    uint16_t bateria_mv = 2900 + esp_random() % 200;       // simulada
    float temp = 20.0f + (esp_random() % 600) / 100.0f;    // simulada
    int16_t temp_88 = (int16_t)(temp * 256.0f);            // punto fijo 8.8 con signo
    uint32_t decimas = (uint32_t)(esp_timer_get_time() / 100000); // tiempo encendido en 0,1 s

    buf[n++] = 0x11;         // largo: 1 (tipo) + 2 (UUID) + 14 (frame) = 17
    buf[n++] = 0x16;         // tipo: Service Data, UUID de 16 bits
    buf[n++] = 0xAA;         // UUID 0xFEAA (little endian)
    buf[n++] = 0xFE;
    buf[n++] = 0x20;         // frame TLM
    buf[n++] = 0x00;         // versión 0 (sin cifrar)
    buf[n++] = bateria_mv >> 8;
    buf[n++] = bateria_mv & 0xFF;
    buf[n++] = (uint16_t)temp_88 >> 8;
    buf[n++] = (uint16_t)temp_88 & 0xFF;
    // Contador de anuncios y tiempo encendido: 4 bytes cada uno, el más significativo primero
    for (int i = 3; i >= 0; i--) buf[n++] = anuncios_estimados >> (8 * i);
    for (int i = 3; i >= 0; i--) buf[n++] = decimas >> (8 * i);

    ESP_LOGI(TAG, "TLM: batería %u mV, temp %.2f °C, anuncios %lu, encendido %lu,%lu s",
             bateria_mv, temp_88 / 256.0, (unsigned long)anuncios_estimados,
             (unsigned long)decimas / 10, (unsigned long)decimas % 10);
    return n; // 25 bytes
}

/* Frame UID: identidad fija, como un iBeacon pero en formato abierto. */
static int armar_uid(uint8_t *buf)
{
    int n = encabezado(buf);
    buf[n++] = 0x17;               // largo: 1 + 2 + 20 = 23
    buf[n++] = 0x16;
    buf[n++] = 0xAA;
    buf[n++] = 0xFE;
    buf[n++] = 0x00;               // frame UID
    buf[n++] = (uint8_t)TX_POWER_0M;
    // Identidad: espacio de nombres (10 B) seguido de la instancia (6 B)
    memcpy(&buf[n], UID_NAMESPACE, 10); n += 10;
    memcpy(&buf[n], UID_INSTANCIA, 6);  n += 6;
    buf[n++] = 0x00;               // RFU
    buf[n++] = 0x00;
    return n; // 31 bytes: el máximo de un anuncio legacy
}

/* Detiene, cambia los datos y vuelve a anunciar. */
static void anunciar(const uint8_t *datos, int largo)
{
    // No se pueden cambiar los datos mientras se anuncia: primero se detiene
    if (ble_gap_adv_active()) ble_gap_adv_stop();

    // Carga los bytes tal cual (NimBLE no los arma: ya vienen en formato largo-tipo-valor)
    int rc = ble_gap_adv_set_data(datos, largo);
    if (rc != 0) {
        ESP_LOGE(TAG, "ble_gap_adv_set_data: %d", rc);
        return;
    }
    struct ble_gap_adv_params p = {
        .conn_mode = BLE_GAP_CONN_MODE_NON,     // no conectable: ADV_NONCONN_IND
        .disc_mode = BLE_GAP_DISC_MODE_GEN,
        // Intervalo fijo: mínimo y máximo iguales
        .itvl_min = BLE_GAP_ADV_ITVL_MS(INTERVALO_MS),
        .itvl_max = BLE_GAP_ADV_ITVL_MS(INTERVALO_MS),
    };
    // Anuncia sin límite de tiempo. Sin callback de eventos: nadie puede conectarse
    rc = ble_gap_adv_start(own_addr_type, NULL, BLE_HS_FOREVER, &p, NULL, NULL);
    if (rc != 0) ESP_LOGE(TAG, "ble_gap_adv_start: %d", rc);
}

static void tarea_beacon(void *arg)
{
    uint8_t buf[31];
    int64_t inicio = esp_timer_get_time();
    for (int ciclo = 0;; ciclo++) {
        // Contador aproximado: un evento de advertising por intervalo. NimBLE no expone
        // la cantidad real de PDU; para la clase alcanza con esta estimación
        anuncios_estimados = (esp_timer_get_time() - inicio) / (INTERVALO_MS * 1000);

        // De cada 5 ciclos de 2 s: 4 con TLM (8 s) y 1 con UID (2 s)
        if (ciclo % 5 == 4) {
            anunciar(buf, armar_uid(buf));
            ESP_LOGI(TAG, "UID: instancia %d", CONFIG_BEACON_INSTANCIA);
        } else {
            anunciar(buf, armar_tlm(buf));
        }
        // Mientras tanto el controlador repite el mismo anuncio cada INTERVALO_MS
        vTaskDelay(pdMS_TO_TICKS(2000));
    }
}

static void on_sync(void)
{
    // Dirección: pública si el chip la tiene; si no, aleatoria estática
    ble_hs_util_ensure_addr(0);
    // Elige el tipo de dirección propia que se usa al anunciar
    ble_hs_id_infer_auto(0, &own_addr_type);

    uint8_t addr[6] = {0};
    // Lee la dirección propia; viene en little endian, por eso se imprime al revés
    ble_hs_id_copy_addr(own_addr_type, addr, NULL);
    ESP_LOGI(TAG, "dirección %02X:%02X:%02X:%02X:%02X:%02X (%s)",
             addr[5], addr[4], addr[3], addr[2], addr[1], addr[0],
             own_addr_type == BLE_OWN_ADDR_PUBLIC ? "pública" : "aleatoria");

    // Recién ahora la pila puede anunciar: se lanza la tarea del beacon
    xTaskCreate(tarea_beacon, "beacon", 4096, NULL, 5, NULL);
}

static void on_reset(int reason)
{
    // Host y controlador perdieron la sincronización; al recuperarla se llama on_sync
    ESP_LOGW(TAG, "la pila se reinició, motivo %d", reason);
}

static void host_task(void *param)
{
    // Tarea del host NimBLE: procesa los eventos de la pila
    nimble_port_run(); // vuelve solo con nimble_port_stop()
    nimble_port_freertos_deinit();
}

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

    // Inicializa controlador + HCI + host
    ESP_ERROR_CHECK(nimble_port_init());
    // Se llama cuando host y controlador están listos
    ble_hs_cfg.sync_cb = on_sync;
    ble_hs_cfg.reset_cb = on_reset;
    // Lanza la tarea del host NimBLE
    nimble_port_freertos_init(host_task);
}
