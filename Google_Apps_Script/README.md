# Google Apps Script implementation guide

The six supplied scripts belong to the same spreadsheet-bound Apps Script project. They share helper functions, so keep all six together.

## Files and responsibilities

| File | Main purpose |
|---|---|
| [Code.gs](Code.gs) | Original PBL single-record reception, input validation, fixed-alpha EMA, and PBL menu/trigger |
| [Forecasting_Analysis.gs](Forecasting_Analysis.gs) | Historical model comparisons using SMA, EMA, Linear Regression and Holt-Winters |
| [Mini_Forecasting.gs](Mini_Forecasting.gs) | Adaptive EMA, error-percentile prediction intervals and hourly forecasting |
| [AI_Analysis.gs](AI_Analysis.gs) | Groq integration, preprocessing, generated analyses and automatic reports |
| [Forecast_Testing.gs](Forecast_Testing.gs) | Fixed vs adaptive EMA accuracy validation using MAE |
| [AI_Testing.gs](AI_Testing.gs) | API response-time checks, trend/summary recalculation and simulated HTTP response tests |

## Setup

1. Open the project spreadsheet and its bound Apps Script editor. For a separate test spreadsheet, prepare a sheet named `Collected Data` with the first three columns `Timestamp`, `Temperature (°C)` and `Humidity (%)` in row 1. The operating project also contains `Is Latest` and `Record ID`.
2. Copy the six script files into the editor with their original filenames.
3. Set the spreadsheet and project time zones to Asia/Kuala_Lumpur to match the report timestamps.
4. In Project Settings, add your own `GROQ_API_KEY` under Script Properties. Do not copy a key into code or commit it.
5. Run `mpTestGroqAPI` to check the connection; authorize the required Google services when prompted.
6. Run `mpCompareForecastAlgorithms` and `mpEvaluateSeasonalModels` to produce the comparison sheets. Use `mpGenerateMiniForecasts` for the adaptive forecasts, with sufficient fresh sensor data.
7. Run `mpRealTimeAnalysis`, `mpTrendAnalysis`, `mpPredictiveInsights`, `mpDailySummary` and `mpWeeklySummary` as required for manual testing.
8. Run `mpEnableMiniForecasts`, `mpEnableRealTimeAnalysis` and `mpEnableAIReports` once to schedule the mini-project tasks. Each helper removes existing triggers for its corresponding function before creating replacements. Leave the existing PBL triggers alone if they are needed by the original system.

To reproduce batch-enabled data collection, obtain and verify the batch-compatible deployed reception code before configuring the ESP32 URL. The supplied Code.gs snapshot uses a single-record format, as described in the main README. Do not redeploy it over an operating endpoint merely to test this repository.

## AI function explanations

| Function | What it does |
|---|---|
| `mpCallGroq(prompt)` | Reads the API key from Script Properties, sets the model and request parameters, and sends the JSON request through HTTPS. |
| `mpProcessGroqResponse(response)` | Checks HTTP response status, rejects rate limits and other errors, parses the JSON response and returns the message content. |
| `mpTestGroqAPI()` | Performs a simple connection check. |
| `mpAIReadValidData()` | Reads sensor data, filters invalid records and sorts valid records by timestamp. |
| `mpSaveAIAnalysis(type, period, summary)` | Stores the timestamp, analysis type, period and generated text in the AI Analysis sheet. |
| `mpRealTimeAnalysis()` | Summarizes the latest valid sensor reading and its age, classifying readings older than 30 minutes as historical. |
| `mpTrendStatistics(data, hours, endTime)` | Calculates statistics and the number of valid readings within a specified time window. |
| `mpTrendAnalysis()` | Uses the statistics for 1-, 6- and 24-hour periods to generate a short trend report. |
| `mpPredictiveInsights()` | Reads Mini Forecast Data and asks AI to compare the supplied forecasts with the latest observed reading, including expired or unavailable forecasts. |
| `mpGenerateReport(type, hours)` | Calculates the requested summary-period statistics and prepares the AI report prompt. |
| `mpDailySummary()` | Generates a summary of the past 24 hours. |
| `mpWeeklySummary()` | Generates a summary of the past 168 hours. |
| `mpEnableAIReports()` | Creates daily and Monday weekly reporting triggers at approximately 8 AM Malaysian time. |
| `mpEnableRealTimeAnalysis()` | Creates a time-based real-time analysis trigger every 30 minutes. |

The AI is used to explain supplied measurements and forecasts. It does not replace the numerical EMA calculation or independently establish forecast accuracy. Prompts request short, structured responses and instruct the model to use supplied values only. The configured completion limit is 1024 tokens. Errors throw exceptions; immediate automatic API retry is not implemented.

## Forecasting function explanations

| Function | Purpose |
|---|---|
| `mpForecastWindow` | Selects readings within the previous 24 hours at a given forecast origin. |
| `mpAdaptiveEMA` | Tests candidate alphas 0.3, 0.1 and 0.5, selecting the lowest MAE on suitable adjacent sampling intervals when there are enough comparisons. |
| `mpForecastInterval` | Estimates a prediction interval using the 2.5th and 97.5th percentiles of past signed errors; returns blank bounds when fewer than 40 errors are available. |
| `mpGenerateMiniForecasts` | Gets recent valid data, checks freshness, matches historical predictions to observations, and writes the three revised horizons and bounds. |
| `mpEnableMiniForecasts` | Schedules hourly adaptive forecasts. |
| `mpCompareForecastAlgorithms` | Compares SMA, fixed EMA and Linear Regression using historical forecast matches. |
| `mpEvaluateSeasonalModels` | Evaluates the methods including Holt-Winters on contiguous hourly observations when sufficient history exists. |

## Test functions

- `mpTestForecastAccuracy`: historical backtest of fixed and adaptive EMA using the same matched cases.
- `mpTestAIResponseTime`: three live simple requests, timing successful non-empty responses.
- `mpValidateTrendAnalysis`: recalculates net changes and record counts for the test timestamp.
- `mpValidateAISummaries`: recalculates historical summary statistics for the test periods.
- `mpTestAPIErrorHandling`: passes simulated HTTP responses directly to the production response handler.

The trend and daily/weekly validation functions contain fixed timestamps from 27 December 2026, so these must be updated to the relevant analysis timestamps for new tests. Test functions are run manually, not scheduled.
