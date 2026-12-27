# Hardware documentation and assembly guide

## Components

- ESP32 development board
- DHT11 three-pin temperature and humidity sensor module
- Three jumper wires
- USB cable and compatible USB power source, including the portable power setup shown below

## Confirmed wiring

| DHT11 module | ESP32 terminal |
|---|---|
| VCC | 3.3V |
| DATA | D16 (GPIO16) |
| GND | GND |

![ESP32 and DHT11 wiring diagram](../Circuit_Diagram/ESP32_DHT11_Wiring.png)

The diagram represents the electrical connections schematically. The placement and spacing of labels are simplified and do not constitute an exact physical pinout drawing. Check the pin labels on the actual board.

## Assembly and configuration

1. Disconnect USB power before wiring.
2. Connect the DHT11 VCC terminal to the ESP32 3.3V terminal.
3. Connect the DHT11 DATA terminal to ESP32 D16/GPIO16.
4. Connect DHT11 GND to ESP32 GND. Check for loose connections and confirm each terminal label.
5. Open the provided Arduino sketch (`TSO2_Mini_Project.ino`) with `GoogleRootCA.h` in the same sketch folder. Install the ESP32 Arduino board package, DHT sensor library and ArduinoJson library. The exact installed library versions were not recorded.
6. Configure the Wi-Fi SSID, password and deployed Apps Script URL locally. Do not upload credentials to GitHub. Confirm the receiver uses the expected format before enabling batch transmission.
7. Select the appropriate ESP32 development board and serial port, then upload the firmware.
8. Connect USB power and open the Serial Monitor at 115200 baud. Enter `s` to display a health report.
9. Wait for the sampling interval and check received temperature/humidity records and transmission acknowledgments. Check that the original timestamps and record IDs are preserved by the corresponding deployed batch receiver.
10. The provided RAM buffer is not persistent across power loss or reset. The manual watchdog test (`w`, when enabled) should only be used under controlled test conditions with an empty buffer.

## Firmware configuration

| Parameter | Setting |
|---|---|
| DHT pin | GPIO16 |
| Sensor type | DHT11 |
| Status LED | GPIO2 |
| Serial baud | 115200 |
| Sampling interval | 600,000 ms (10 minutes) |
| Wi-Fi reconnect interval | 15,000 ms |
| Data retry interval | 15,000 ms |
| Buffer | RAM circular FIFO, 144 readings |
| Maximum batch size | 6 readings |

## Hardware photographs

### 1. Assembled prototype

![Assembled ESP32 and DHT11](Photos/01_Assembled_Prototype.webp)

### 2. Front view

![Front view with board and sensor indicators](Photos/02_Front_View.webp)

### 3. Side view and wiring

![Side view of ESP32 and jumper wires](Photos/03_Side_View.webp)

### 4. Portable power setup

![ESP32 and DHT11 alongside USB power bank](Photos/04_Portable_Power_Setup.webp)

### 5. Rear view

![Rear view of the ESP32 and DHT11 modules](Photos/05_Rear_View.webp)

The photographs show the assembled hardware and power setup; they do not establish measured power consumption or battery service time.
