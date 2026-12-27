# Mini Project: Real-Time IoT Temperature and Humidity Forecasting System with AI-powered Analysis

**Course:** BVI3114 Technology System Optimization II  
**Programme:** Bachelor of Technology in Industrial Electronic Automation with Honours  
**University:** Universiti Malaysia Pahang Al-Sultan Abdullah (UMPSA)

| Group member | Matric number |
|---|---|
| Muhammad Imran Hakim bin Latif | VC24001 |
| Ahmad Syah Aidil Ikhwan bin Roslan | VC24012 |

## Project overview

This project extends the original PBL environmental monitoring system. An ESP32 with a DHT11 sensor collects temperature and humidity readings at 10-minute intervals. Google Sheets stores the readings, Google Apps Script processes the data and generates forecasts, Groq provides AI-assisted descriptions and summaries, and Looker Studio presents the results.

```mermaid
flowchart LR
    A[DHT11 sensor] --> B[ESP32]
    B -->|Wi-Fi / HTTPS| C[Apps Script reception]
    C --> D[Google Sheets]
    D --> E[Adaptive EMA forecasting]
    D --> F[AI analysis using Groq]
    E --> D
    E --> F
    F --> D
    D --> G[Looker Studio dashboard]
```

## Hardware and software

| Component | Purpose |
|---|---|
| ESP32 development board | Sensor acquisition, local buffering, Wi-Fi and HTTPS transmission |
| DHT11 module | Temperature and relative humidity readings |
| USB cable / portable power supply | ESP32 power |
| Arduino IDE | ESP32 firmware development |
| Google Sheets and Google Apps Script | Data storage, processing, forecasting and scheduled operations |
| Groq API | Real-time analysis, trends, predictive insights and reports |
| Looker Studio | Data visualization |

## Repository structure

- [ESP32 firmware](ESP32/TSO2_Mini_Project/TSO2_Mini_Project.ino) and [Google root certificates](ESP32/TSO2_Mini_Project/GoogleRootCA.h)
- [Google Apps Script setup and function guide](Google_Apps_Script/README.md)
- [Circuit wiring diagram](Circuit_Diagram/ESP32_DHT11_Wiring.png)
- [Hardware documentation and assembly guide](Hardware_Documentation/README.md)
- [Testing results and limitations](Testing_Results.md)

## System operation

- Temperature and humidity sampling: every 10 minutes.
- The ESP32 firmware includes a RAM FIFO buffer for up to 144 readings, a maximum batch size of six, Wi-Fi reconnection, transmission retries, health diagnostics, status LED and watchdog timer.
- Adaptive EMA forecasts: 1, 6 and 24 hours; scheduled hourly.
- AI real-time analysis: scheduled every 30 minutes.
- Daily summary: scheduled around 8 AM Malaysian time.
- Weekly summary: scheduled on Mondays around 8 AM Malaysian time.
- Trend analysis and predictive insights: on demand.
- Forecasting is stopped when the latest sensor data is more than 30 minutes old. AI analysis labels readings older than 30 minutes as historical.

The Groq model used in the supplied code is `openai/gpt-oss-20b`. Groq was used in place of Gemini for AI integration. API usage remains subject to provider limits.

## Forecasting approach

SMA, EMA and Linear Regression were evaluated using historical readings. Holt-Winters was also evaluated on a limited set of contiguous hourly data. Adaptive EMA chooses a smoothing factor of 0.1, 0.3 or 0.5 for each sensor variable based on historical one-step error. The estimated 95% prediction interval uses historical forecast-error percentiles; its actual coverage has not been independently verified. The simple EMA point forecasts do not directly model trend or seasonality.

## Project access

- [Google Sheets: collected data, forecasts and AI analysis](https://docs.google.com/spreadsheets/d/1y1YVXBabcObzLLireiLEXDms6PpuWKHurtMJqkr7smA/edit)
- [Looker Studio dashboard](https://datastudio.google.com/reporting/61a1f588-1410-4426-b282-0236684144bc)

Access is subject to the respective sharing settings. No sharing permissions have been changed.

## Reproduction and security notes

This repository preserves the supplied project source files. The ESP32 Wi-Fi credentials and deployed web-app URL are replaced with placeholders for safe distribution; configure these locally before uploading. Store the Groq key in Apps Script Script Properties under `GROQ_API_KEY`, never in the repository.

**Data receiver version:** The supplied `Code.gs` implements the single-record reception format and server-generated timestamp. The supplied ESP32 firmware enables batch mode and expects a receiver supporting a `readings` array and `acceptedIds` acknowledgment. Batch transmission was observed during project testing, but the receiver snapshot supplied here does not contain that batch implementation. For reproducing the exact batch-enabled system, use the corresponding deployed batch-compatible receiver. Do not replace the working deployment with this snapshot without checking compatibility. The original source is retained as requested.

## References

- [Google Apps Script Spreadsheet service](https://developers.google.com/apps-script/reference/spreadsheet)
- [Google Apps Script installable triggers](https://developers.google.com/apps-script/guides/triggers/installable)
- [Google Apps Script URL Fetch service](https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app)
- [Groq API quickstart](https://console.groq.com/docs/quickstart)
- [Groq API rate limits](https://console.groq.com/docs/rate-limits)
- Hyndman, R. J., & Athanasopoulos, G. (2021). [Forecasting: Principles and Practice, 3rd ed.](https://otexts.com/fpp3/)
- [NIST/SEMATECH e-Handbook: Single Moving Average](https://www.itl.nist.gov/div898/handbook/pmc/section4/pmc421.htm)
