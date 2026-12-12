idf_component_register(SRCS "main.c" "wifi.c"
                       INCLUDE_DIRS "."
                       PRIV_REQUIRES mqtt nvs_flash esp_netif driver esp_wifi esp_event)
