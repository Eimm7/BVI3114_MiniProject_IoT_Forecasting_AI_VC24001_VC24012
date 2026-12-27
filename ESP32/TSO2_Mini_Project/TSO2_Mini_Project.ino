#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <time.h>
#include <esp_random.h>
#include <esp_task_wdt.h>
#include <esp_idf_version.h>
#include <esp_system.h>
#include <esp_err.h>
#include "GoogleRootCA.h"

// WiFi credentials and Google Apps Script URL
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";
const char* scriptURL = "YOUR_DEPLOYED_APPS_SCRIPT_WEB_APP_URL";

// DHT sensor configuration
#define DHTPIN 16
#define DHTTYPE DHT11
DHT dht(DHTPIN, DHTTYPE);

// Sampling interval (10 minutes)
const unsigned long sendInterval = 600000;
unsigned long previousMillis = 0;

// WiFi reconnection interval (15 seconds)
const unsigned long reconnectInterval = 15000;
unsigned long previousReconnectMillis = 0;
bool wifiConnected = false;

// Data retry interval (15 seconds)
const unsigned long retryInterval = 15000;
unsigned long previousRetryMillis = 0;

// A record in the local RAM buffer
struct SensorReading {
  float temperature;
  float humidity;
  unsigned long sampleMillis;
  String timestamp;
  String recordId;
};

// Circular FIFO buffer: up to 144 readings (24 hours at 10 minutes)
const int BUFFER_CAPACITY = 144;

// Enable batch mode after Part 3 supports batch acknowledgments.
const bool ENABLE_BATCHING = true;
const int MAX_BATCH_SIZE = 6;
SensorReading dataBuffer[BUFFER_CAPACITY];
int bufferHead = 0;
int bufferCount = 0;

// Unique record IDs remain unchanged during retries
String bootId;
unsigned long recordSequence = 0;

// System health monitoring interval (10 minutes)
const unsigned long healthInterval = 600000;
unsigned long previousHealthMillis = 0;

// Sensor diagnostic counters
unsigned long sensorAttempts = 0;
unsigned long validReadings = 0;
unsigned long invalidReadings = 0;
unsigned long consecutiveSensorFailures = 0;
float lastValidTemperature = 0.0;
float lastValidHumidity = 0.0;
unsigned long lastValidSampleMillis = 0;

// WiFi diagnostic counters
unsigned long wifiDisconnectCount = 0;
unsigned long wifiReconnectAttempts = 0;

// Transmission and buffer diagnostic counters
unsigned long transmissionAttempts = 0;
unsigned long successfulTransmissions = 0;
unsigned long failedTransmissions = 0;
unsigned long confirmedRecords = 0;
unsigned long discardedRecords = 0;
bool lastTransmissionSuccessful = false;
String lastSuccessfulUpload = "";

// Status LED configuration
const int STATUS_LED_PIN = 2;
const bool STATUS_LED_ACTIVE_HIGH = true;

const int LED_MODE_NORMAL = 0;
const int LED_MODE_SLOW_BLINK = 1;
const int LED_MODE_FAST_BLINK = 2;

const unsigned long slowBlinkInterval = 1000;
const unsigned long fastBlinkInterval = 250;

unsigned long previousLEDMillis = 0;
int previousLEDMode = -1;
bool statusLEDOn = false;

// Task watchdog configuration
const uint32_t WATCHDOG_TIMEOUT_SECONDS = 120;

// Enable the manual test.
const bool ENABLE_WATCHDOG_TEST = true;

bool watchdogEnabled = false;
bool watchdogFeedFailed = false;


// Validate sensor readings
bool validateSensorReading(float temperature, float humidity) {

  if (isnan(temperature) || isnan(humidity)) {
    Serial.println("Error: DHT11 reading failed.");
    return false;
  }

  if (temperature < 0.0 || temperature > 50.0) {
    Serial.println("Error: Temperature out of range.");
    return false;
  }

  if (humidity < 20.0 || humidity > 90.0) {
    Serial.println("Error: Humidity out of range.");
    return false;
  }

  return true;
}


// Monitor WiFi connection and reconnect automatically
void monitorWiFi() {

  unsigned long currentMillis = millis();

  if (WiFi.status() == WL_CONNECTED) {

    if (!wifiConnected) {
      wifiConnected = true;

      Serial.println("WiFi connected successfully!");
      Serial.print("IP Address: ");
      Serial.println(WiFi.localIP());

      // Synchronize ESP32 time using NTP (UTC)
      configTime(0, 0, "pool.ntp.org", "time.google.com");
    }

  } else {

    if (wifiConnected) {
      wifiConnected = false;
      wifiDisconnectCount++;
      Serial.println("WiFi disconnected!");
    }

    if (currentMillis - previousReconnectMillis >= reconnectInterval) {
      previousReconnectMillis = currentMillis;
      wifiReconnectAttempts++;
      WiFi.reconnect();
    }
  }
}


// Get the UTC timestamp at the time of a sensor reading
String getTimestamp(unsigned long sampleMillis) {

  time_t now = time(nullptr);

  // Reject the default clock value until NTP has set a valid date
  if (now < 1704067200) {
    return "";
  }

  // Estimate the original sample time if synchronization happened later
  unsigned long elapsedSeconds = (millis() - sampleMillis) / 1000UL;
  time_t sampleTime = now - (time_t)elapsedSeconds;

  struct tm timeinfo;
  if (gmtime_r(&sampleTime, &timeinfo) == nullptr) {
    return "";
  }

  char timestamp[25];

  if (strftime(timestamp, sizeof(timestamp),
               "%Y-%m-%dT%H:%M:%SZ", &timeinfo) == 0) {
    return "";
  }

  return String(timestamp);
}


// Remove the oldest buffered record
void removeOldestReading() {

  if (bufferCount == 0) {
    return;
  }

  dataBuffer[bufferHead].timestamp = "";
  dataBuffer[bufferHead].recordId = "";

  bufferHead = (bufferHead + 1) % BUFFER_CAPACITY;
  bufferCount--;
}


// Add a sensor reading to the local buffer
void addToBuffer(float temperature, float humidity,
                 unsigned long sampleMillis, String timestamp) {

  // If the buffer is full, keep the most recent readings
  if (bufferCount == BUFFER_CAPACITY) {
    Serial.println("Warning: Buffer full. Oldest reading discarded.");
    discardedRecords++;
    removeOldestReading();
  }

  int tail = (bufferHead + bufferCount) % BUFFER_CAPACITY;

  dataBuffer[tail].temperature = temperature;
  dataBuffer[tail].humidity = humidity;
  dataBuffer[tail].sampleMillis = sampleMillis;
  dataBuffer[tail].timestamp = timestamp;

  // Assign an ID
  recordSequence++;
  dataBuffer[tail].recordId = bootId + "-" + String(recordSequence);

  bufferCount++;

  Serial.print("Reading stored in local buffer. Pending records: ");
  Serial.println(bufferCount);
}


// Check whether Apps Script confirms every record in the request
bool verifyResponse(String response, int batchCount) {

  DynamicJsonDocument responseDoc(2048);
  DeserializationError error =
    deserializeJson(responseDoc, response);

  if (error || responseDoc["status"] != "success") {
    Serial.println("Data storage could not be confirmed.");
    return false;
  }

  // Compatibility mode uses the original single-record response.
  if (!ENABLE_BATCHING) {
    Serial.println("Data sent successfully (single-record mode).");
    return true;
  }

  // Batch mode requires explicit acknowledgment of all record IDs.
  JsonArray acceptedIds = responseDoc["acceptedIds"].as<JsonArray>();

  if (acceptedIds.isNull() || acceptedIds.size() != batchCount) {
    Serial.println("Error: Missing or incomplete batch acknowledgment.");
    return false;
  }

  // Compare every expected ID, regardless of acknowledgment order.
  for (int i = 0; i < batchCount; i++) {

    int index = (bufferHead + i) % BUFFER_CAPACITY;
    bool found = false;

    for (JsonVariant id : acceptedIds) {
      const char* confirmedId = id.as<const char*>();

      if (confirmedId != nullptr &&
          dataBuffer[index].recordId == confirmedId) {
        found = true;
        break;
      }
    }

    if (!found) {
      Serial.println("Error: Batch record ID not acknowledged.");
      return false;
    }
  }

  Serial.print("Batch confirmed: ");
  Serial.println(batchCount);
  return true;
}


// Retrieve the Apps Script response without repeating the POST
bool getRedirectResponse(String redirectURL, int batchCount) {

  // Accept only the expected HTTPS response host
  if (!redirectURL.startsWith("https://script.googleusercontent.com/")) {
    Serial.println("Unexpected redirect URL.");
    return false;
  }

  WiFiClientSecure client;
  client.setCACert(GOOGLE_ROOT_CA);

  HTTPClient http;

  if (!http.begin(client, redirectURL)) {
    Serial.println("Failed to initialize redirect connection.");
    return false;
  }

  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  http.setConnectTimeout(10000);
  http.setTimeout(10000);

  // Use GET to retrieve the response only
  int httpCode = http.GET();

  Serial.print("Redirect GET response: ");
  Serial.println(httpCode);

  String response = "";

  if (httpCode == 200) {
    response = http.getString();
  }

  http.end();

  if (httpCode == 200) {
    return verifyResponse(response, batchCount);
  }

  Serial.println("Data storage could not be confirmed.");
  return false;
}


// Send a group of pending sensor records securely to Google Sheets
bool sendBatchToGoogleSheets(int batchCount) {

  if (batchCount < 1 || batchCount > MAX_BATCH_SIZE ||
      batchCount > bufferCount) {
    return false;
  }

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi unavailable. Data cannot be sent.");
    return false;
  }

  // Only allow the expected HTTPS Apps Script endpoint
  if (!String(scriptURL).startsWith("https://script.google.com/")) {
    Serial.println("Invalid Google Apps Script HTTPS URL.");
    return false;
  }

  WiFiClientSecure client;
  client.setCACert(GOOGLE_ROOT_CA);

  HTTPClient http;

  if (!http.begin(client, scriptURL)) {
    Serial.println("Failed to initialize HTTPS connection.");
    return false;
  }

  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  http.setConnectTimeout(10000);
  http.setTimeout(10000);
  http.addHeader("Content-Type", "application/json");

  const char* headerKeys[] = {"Location"};
  http.collectHeaders(headerKeys, 1);

  // Prepare the JSON request in heap memory.
  DynamicJsonDocument doc(3072);

  if (ENABLE_BATCHING) {

    // Add up to six readings to one JSON array.
    JsonArray readings = doc.createNestedArray("readings");

    for (int i = 0; i < batchCount; i++) {

      int index = (bufferHead + i) % BUFFER_CAPACITY;
      SensorReading& reading = dataBuffer[index];
      JsonObject record = readings.createNestedObject();

      record["timestamp"] = reading.timestamp;
      record["temperature"] = reading.temperature;
      record["humidity"] = reading.humidity;
      record["recordId"] = reading.recordId;
    }

  } else {

    // Keep compatibility with the original single-record Apps Script.
    SensorReading& reading = dataBuffer[bufferHead];

    doc["timestamp"] = reading.timestamp;
    doc["temperature"] = reading.temperature;
    doc["humidity"] = reading.humidity;
    doc["recordId"] = reading.recordId;
  }

  if (doc.overflowed()) {
    Serial.println("Error: JSON document overflow.");
    http.end();
    return false;
  }

  String jsonString;
  serializeJson(doc, jsonString);

  // Each batch uses one POST (the redirect GET only retrieves the response).
  int httpCode = http.POST(jsonString);

  Serial.print("HTTPS POST response: ");
  Serial.println(httpCode);

  String redirectURL = "";
  String response = "";

  if (httpCode == 302 || httpCode == 303) {
    redirectURL = http.header("Location");
  } else if (httpCode == 200) {
    response = http.getString();
  } else if (httpCode < 0) {
    Serial.println(http.errorToString(httpCode));
  }

  http.end();
  client.stop();

  if (httpCode == 302 || httpCode == 303) {
    return getRedirectResponse(redirectURL, batchCount);
  }

  if (httpCode == 200) {
    return verifyResponse(response, batchCount);
  }

  Serial.println("Data storage could not be confirmed.");
  return false;
}


// Collect a valid sensor reading independently of WiFi status
void collectSensorReading() {

  unsigned long sampleMillis = millis();
  sensorAttempts++;

  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();

  if (!validateSensorReading(temperature, humidity)) {
    invalidReadings++;
    consecutiveSensorFailures++;

    Serial.println("Invalid sensor reading detected. Skipping.");
    return;
  }

  // Update the sensor health status after a valid reading
  validReadings++;
  consecutiveSensorFailures = 0;
  lastValidTemperature = temperature;
  lastValidHumidity = humidity;
  lastValidSampleMillis = sampleMillis;

  Serial.print("Temperature: ");
  Serial.print(temperature);
  Serial.print("C, Humidity: ");
  Serial.print(humidity);
  Serial.println("%");

  String timestamp = getTimestamp(sampleMillis);

  if (timestamp == "") {
    Serial.println("Time not synchronized. Timestamp pending.");
  } else {
    Serial.print("Timestamp (UTC): ");
    Serial.println(timestamp);
  }

  // Every valid reading is queued before any transmission attempt
  addToBuffer(temperature, humidity, sampleMillis, timestamp);
}


// Send up to MAX_BATCH_SIZE pending records in FIFO order
void processBuffer() {

  if (bufferCount == 0 || WiFi.status() != WL_CONNECTED) {
    return;
  }

  unsigned long currentMillis = millis();

  // Limit retries to one attempt every 15 seconds
  if (currentMillis - previousRetryMillis < retryInterval) {
    return;
  }

  // Select the oldest records. Online data is still sent without delay.
  int batchCount = bufferCount;

  if (batchCount > MAX_BATCH_SIZE) {
    batchCount = MAX_BATCH_SIZE;
  }

  if (!ENABLE_BATCHING) {
    batchCount = 1;
  }

  // Recover missing timestamps after NTP synchronization.
  for (int i = 0; i < batchCount; i++) {

    int index = (bufferHead + i) % BUFFER_CAPACITY;
    SensorReading& reading = dataBuffer[index];

    if (reading.timestamp == "") {
      reading.timestamp = getTimestamp(reading.sampleMillis);

      if (reading.timestamp == "") {
        Serial.println("Waiting for NTP. Buffered data retained.");
        previousRetryMillis = millis();
        return;
      }

      Serial.println("Buffered timestamp estimated from synchronized time.");
    }

    Serial.print("Record ID: ");
    Serial.println(reading.recordId);
    Serial.print("Original timestamp (UTC): ");
    Serial.println(reading.timestamp);
  }

  Serial.print("Sending batch of ");
  Serial.print(batchCount);
  Serial.println(" record(s)...");

  transmissionAttempts++;

  bool sent = sendBatchToGoogleSheets(batchCount);
  lastTransmissionSuccessful = sent;

  // Remove the entire batch only when every ID is confirmed.
  if (sent) {

    successfulTransmissions++;
    confirmedRecords += batchCount;
    lastSuccessfulUpload = getTimestamp(millis());

    for (int i = 0; i < batchCount; i++) {
      removeOldestReading();
    }

    Serial.print("Records removed: ");
    Serial.println(batchCount);

    Serial.print("Pending records: ");
    Serial.println(bufferCount);

  } else {

    failedTransmissions++;

    // Retry the same stable record IDs.
    Serial.println("Batch unconfirmed. All pending records retained.");
  }

  previousRetryMillis = millis();
}


// Set the physical status LED according to its active level
void setStatusLED(bool on) {

  statusLEDOn = on;

  if (STATUS_LED_ACTIVE_HIGH) {
    digitalWrite(STATUS_LED_PIN, on ? HIGH : LOW);
  } else {
    digitalWrite(STATUS_LED_PIN, on ? LOW : HIGH);
  }
}


// Determine the current system status LED pattern
int getStatusLEDMode() {

  // Slow blink: waiting for WiFi or a valid clock
  if (WiFi.status() != WL_CONNECTED ||
      time(nullptr) < 1704067200) {
    return LED_MODE_SLOW_BLINK;
  }

  // Fast blink: invalid sensor reading or pending data
  if (consecutiveSensorFailures > 0 || bufferCount > 0) {
    return LED_MODE_FAST_BLINK;
  }

  // Steady ON: online, valid time, no known sensor fault or pending data
  return LED_MODE_NORMAL;
}


// Update the status LED using millis() without adding delay()
void updateStatusLED() {

  int mode = getStatusLEDMode();
  unsigned long currentMillis = millis();

  // Restart the LED pattern when the system status changes
  if (mode != previousLEDMode) {
    previousLEDMode = mode;
    previousLEDMillis = currentMillis;
    setStatusLED(true);
    return;
  }

  if (mode == LED_MODE_NORMAL) {
    return;
  }

  unsigned long blinkInterval;

  if (mode == LED_MODE_SLOW_BLINK) {
    blinkInterval = slowBlinkInterval;
  } else {
    blinkInterval = fastBlinkInterval;
  }

  // Toggle LED after the selected interval
  if (currentMillis - previousLEDMillis >= blinkInterval) {
    previousLEDMillis = currentMillis;
    setStatusLED(!statusLEDOn);
  }
}


// Identify the cause of the previous ESP32 reset
const char* getResetReasonText() {

  switch (esp_reset_reason()) {
    case ESP_RST_POWERON:  return "POWER ON";
    case ESP_RST_SW:       return "SOFTWARE RESET";
    case ESP_RST_TASK_WDT: return "TASK WATCHDOG";
    case ESP_RST_INT_WDT:  return "INTERRUPT WATCHDOG";
    case ESP_RST_WDT:      return "WATCHDOG";
    case ESP_RST_PANIC:    return "PANIC";
    case ESP_RST_BROWNOUT: return "BROWNOUT";
    case ESP_RST_DEEPSLEEP: return "DEEP SLEEP";
    default:              return "OTHER / UNKNOWN";
  }
}


// Initialize the ESP32 Task Watchdog Timer
void initWatchdog() {

  esp_err_t result;

#if ESP_IDF_VERSION_MAJOR >= 5

  // Arduino-ESP32 3.x / ESP-IDF 5.x watchdog configuration
  esp_task_wdt_config_t config = {};
  config.timeout_ms = WATCHDOG_TIMEOUT_SECONDS * 1000UL;
  config.trigger_panic = true;

  // Preserve the default idle-task monitoring configured by the SDK
  config.idle_core_mask = 0;

#if defined(CONFIG_ESP_TASK_WDT_CHECK_IDLE_TASK_CPU0) && CONFIG_ESP_TASK_WDT_CHECK_IDLE_TASK_CPU0
  config.idle_core_mask |= 1U;
#endif

#if defined(CONFIG_ESP_TASK_WDT_CHECK_IDLE_TASK_CPU1) && CONFIG_ESP_TASK_WDT_CHECK_IDLE_TASK_CPU1
  config.idle_core_mask |= 2U;
#endif

  result = esp_task_wdt_init(&config);

  if (result == ESP_ERR_INVALID_STATE) {
    result = esp_task_wdt_reconfigure(&config);
  }

#else

  // Arduino-ESP32 2.x / ESP-IDF 4.x watchdog configuration
  result = esp_task_wdt_init(WATCHDOG_TIMEOUT_SECONDS, true);

#endif

  if (result != ESP_OK) {
    Serial.print("Watchdog initialization failed: ");
    Serial.println(esp_err_to_name(result));
    return;
  }

  // Subscribe the task that runs setup() and loop()
  if (esp_task_wdt_status(NULL) != ESP_OK) {
    result = esp_task_wdt_add(NULL);

    if (result != ESP_OK) {
      Serial.print("Watchdog task subscription failed: ");
      Serial.println(esp_err_to_name(result));
      return;
    }
  }

  watchdogEnabled = true;

  Serial.print("Task Watchdog enabled: ");
  Serial.print(WATCHDOG_TIMEOUT_SECONDS);
  Serial.println(" seconds");
}

void feedWatchdog() {

  if (!watchdogEnabled) {
    return;
  }

  esp_err_t result = esp_task_wdt_reset();

  if (result != ESP_OK) {

    if (!watchdogFeedFailed) {
      Serial.print("Watchdog feed failed: ");
      Serial.println(esp_err_to_name(result));
    }

    watchdogFeedFailed = true;

  } else {
    watchdogFeedFailed = false;
  }
}


// Manual test: simulate a stuck program
void testWatchdog() {

  if (!ENABLE_WATCHDOG_TEST) {
    Serial.println("Manual watchdog test is disabled.");
    return;
  }

  if (!watchdogEnabled || watchdogFeedFailed) {
    Serial.println("Watchdog test cancelled: watchdog unavailable.");
    return;
  }

  // A watchdog reset clears RAM
  if (bufferCount > 0) {
    Serial.println("Watchdog test cancelled: pending records remain.");
    return;
  }

  Serial.println("WATCHDOG TEST: stopping watchdog feed.");
  Serial.print("Expected automatic reboot in about ");
  Serial.print(WATCHDOG_TIMEOUT_SECONDS);
  Serial.println(" seconds.");
  Serial.flush();

  // Start from a fresh watchdog period
  feedWatchdog();

  unsigned long startMillis = millis();
  const unsigned long testDuration =
    (WATCHDOG_TIMEOUT_SECONDS + 15UL) * 1000UL;

  while (millis() - startMillis < testDuration) {
    delay(100);
  }

  Serial.println("Watchdog test failed: no automatic reboot observed.");
  feedWatchdog();
}


// Display system health information
void printSystemHealth() {

  Serial.println();
  Serial.println("========== SYSTEM HEALTH ==========");

  // Device operating time since the last boot
  unsigned long uptime = millis() / 1000UL;

  Serial.print("Uptime: ");
  Serial.print(uptime / 3600UL);
  Serial.print("h ");
  Serial.print((uptime % 3600UL) / 60UL);
  Serial.print("m ");
  Serial.print(uptime % 60UL);
  Serial.println("s");

  Serial.print("Free heap memory: ");
  Serial.print(ESP.getFreeHeap());
  Serial.println(" bytes");

  // Watchdog and reset diagnostics
  Serial.print("Last reset reason: ");
  Serial.println(getResetReasonText());

  Serial.print("Task Watchdog: ");

  if (watchdogEnabled && !watchdogFeedFailed) {
    Serial.print("ACTIVE (");
    Serial.print(WATCHDOG_TIMEOUT_SECONDS);
    Serial.println(" s)");
  } else {
    Serial.println("NOT ACTIVE / FEED ERROR");
  }

  // WiFi status and signal strength
  Serial.print("WiFi: ");
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("CONNECTED | RSSI: ");
    Serial.print(WiFi.RSSI());
    Serial.println(" dBm");
  } else {
    Serial.println("DISCONNECTED");
  }

  Serial.print("WiFi disconnects / reconnect attempts: ");
  Serial.print(wifiDisconnectCount);
  Serial.print(" / ");
  Serial.println(wifiReconnectAttempts);

  // NTP time availability
  Serial.print("Time status: ");
  if (time(nullptr) >= 1704067200) {
    Serial.println("UTC time available");
  } else {
    Serial.println("Waiting for NTP");
  }

  // Display the current commanded status LED pattern
  Serial.print("Status LED: ");

  int ledMode = getStatusLEDMode();

  if (ledMode == LED_MODE_NORMAL) {
    Serial.println("STEADY ON");
  } else if (ledMode == LED_MODE_SLOW_BLINK) {
    Serial.println("SLOW BLINK");
  } else {
    Serial.println("FAST BLINK");
  }

  // Sensor status 
  Serial.print("DHT11 status: ");
  if (sensorAttempts == 0) {
    Serial.println("WAITING FOR FIRST READING");
  } else if (consecutiveSensorFailures > 0) {
    Serial.println("INVALID READING");
  } else {
    Serial.println("OK");
  }

  if (validReadings > 0) {
    Serial.print("Last valid reading: ");
    Serial.print(lastValidTemperature);
    Serial.print(" C / ");
    Serial.print(lastValidHumidity);
    Serial.print(" % | Age: ");
    Serial.print((millis() - lastValidSampleMillis) / 1000UL);
    Serial.println(" s");
  }

  Serial.print("Samples (total / valid / invalid): ");
  Serial.print(sensorAttempts);
  Serial.print(" / ");
  Serial.print(validReadings);
  Serial.print(" / ");
  Serial.println(invalidReadings);

  Serial.print("Consecutive sensor failures: ");
  Serial.println(consecutiveSensorFailures);

  // Pending and discarded records
  Serial.print("Buffer usage: ");
  Serial.print(bufferCount);
  Serial.print(" / ");
  Serial.println(BUFFER_CAPACITY);

  Serial.print("Discarded records: ");
  Serial.println(discardedRecords);

  // Transmission statistics
  Serial.print("Uploads (attempts / successful / failed): ");
  Serial.print(transmissionAttempts);
  Serial.print(" / ");
  Serial.print(successfulTransmissions);
  Serial.print(" / ");
  Serial.println(failedTransmissions);

  Serial.print("Confirmed records: ");
  Serial.println(confirmedRecords);

  Serial.print("Last upload status: ");
  if (transmissionAttempts == 0) {
    Serial.println("NO ATTEMPT");
  } else if (lastTransmissionSuccessful) {
    Serial.println("CONFIRMED");
  } else {
    Serial.println("UNCONFIRMED");
  }

  Serial.print("Last successful upload (UTC): ");
  if (lastSuccessfulUpload == "") {
    Serial.println("Not available");
  } else {
    Serial.println(lastSuccessfulUpload);
  }

  Serial.println("===================================");
  Serial.println();
}


// Show a periodic health report and allow a manual status request
void monitorSystemHealth() {

  // Enter s in Serial Monitor to request an immediate health report.
  while (Serial.available() > 0) {
    char command = Serial.read();

    if (command == 's' || command == 'S') {
      printSystemHealth();
    } else if (command == 'w' || command == 'W') {
      testWatchdog();
    }
  }

  unsigned long currentMillis = millis();

  if (currentMillis - previousHealthMillis >= healthInterval) {
    previousHealthMillis = currentMillis;
    printSystemHealth();
  }
}


void setup() {

  Serial.begin(115200);
  delay(1000);

  Serial.println("ESP32 MINI PROJECT - WATCHDOG TIMER");
  Serial.print("Reset reason: ");
  Serial.println(getResetReasonText());
  Serial.print("Batch mode: ");
  Serial.println(ENABLE_BATCHING ? "ENABLED" : "DISABLED");

  dht.begin();

  // Initialize the configurable system status LED
  pinMode(STATUS_LED_PIN, OUTPUT);
  setStatusLED(false);

  // Include the device identifier and a random boot session identifier
  bootId = String((uint32_t)ESP.getEfuseMac(), HEX)
           + "-" + String(esp_random(), HEX);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(false);
  WiFi.begin(ssid, password);

  previousReconnectMillis = millis();

  Serial.println("Connecting to WiFi...");
  Serial.println("Type s for a system health report.");

  // Enable the watchdog after normal hardware initialization
  initWatchdog();

  if (ENABLE_WATCHDOG_TEST) {
    Serial.println("Type w to test watchdog (only with an empty buffer).");
  }
}


void loop() {

  // A healthy loop continuously resets the watchdog timer
  feedWatchdog();

  monitorWiFi();
  updateStatusLED();

  unsigned long currentMillis = millis();

  // Collect data at the original 10-minute interval
  if (currentMillis - previousMillis >= sendInterval) {

    previousMillis = currentMillis;
    collectSensorReading();
  }

  // Update the LED before and after pending data transmission
  updateStatusLED();

  // Independently process any pending data when WiFi is available
  processBuffer();

  updateStatusLED();

  // Report system health independently of sensor data collection
  monitorSystemHealth();

  // Give the RTOS idle tasks a chance to run
  delay(1);
}
