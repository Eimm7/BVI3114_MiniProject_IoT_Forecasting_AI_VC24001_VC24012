# Testing and optimization

These results summarize the project tests conducted on 26–27 December 2026. They are recorded observations from the project, not new tests run against this repository snapshot.

## Forecasting accuracy

Historical data were evaluated using the same matched observations for both methods. Lower MAE indicates lower average absolute error.

| Horizon | Matched cases | Fixed EMA temperature MAE (°C) | Adaptive EMA temperature MAE (°C) | Fixed EMA humidity MAE (pp) | Adaptive EMA humidity MAE (pp) |
|---|---:|---:|---:|---:|---:|
| 1 hour | 394 | 0.430 | 0.449 | 1.386 | 1.356 |
| 6 hours | 292 | 0.516 | 0.535 | 2.639 | 2.641 |
| 24 hours | 269 | 0.669 | 0.687 | 2.859 | 2.830 |

Adaptive EMA performed better for humidity at 1 and 24 hours; fixed EMA performed better in the other four comparisons. Adaptive EMA was retained for parameter flexibility, not guaranteed accuracy gains.

## AI testing

Three simple Groq API requests completed in 0.33, 0.12 and 0.35 seconds, averaging 0.27 seconds. The measured success rate was 3/3 for this short test.

| Analysis | Validation result |
|---|---|
| Real-time | 11 sampled records matched their sensor temperature and humidity, with consistent reading ages |
| Trend | All nine compared values matched the reference calculations |
| Predictive insights | Forecast values and comparison directions matched for all three horizons |
| Daily summary | Nine reference values matched |
| Weekly summary | Nine reference values matched |

The tested AI reports flagged incomplete datasets. The daily test contained 99/144 readings; the weekly test contained 554/1008 readings.

## Reliability

- On 27 December 2026, the scheduled adaptive forecast at 3:27 PM stopped because sensor data were outdated; the next scheduled run at 4:27 PM completed after new data were received.
- During the network interruption test, two buffered readings were transmitted and acknowledged after reconnection.
- The API response handler passed five **simulated** cases: HTTP 401, 429, 503, empty HTTP 200 response and a subsequent valid HTTP 200 response. An actual API outage/retry was not tested.
- Watchdog and sensor failure handling are implemented in firmware; their independent test outcomes were not supplied here.

## Optimization

The 10-minute sampling interval gives a nominal 144 measurements per day. Scheduling real-time AI analysis every 30 minutes instead of every 10 minutes reduces the theoretical number of scheduled real-time requests from 144 to 48 per day, approximately 66.7%. This calculation excludes daily, weekly and manual requests and is not measured API utilization.

## Limitations

The recorded datasets contain gaps; a sample of successful requests does not guarantee long-term API reliability. Empirical prediction interval coverage and portable power consumption were not independently verified. For reproduction, verify the matching batch receiver deployment described in the main README.
