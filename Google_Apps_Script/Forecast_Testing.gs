// Compare Fixed EMA and Adaptive EMA using historical sensor data
function mpTestForecastAccuracy() {

  var data = mpAIReadValidData();

  if (data.length < 30) {
    throw new Error("Insufficient sensor data");
  }

  var horizons = [1, 6, 24];
  var start = Math.floor(data.length * 0.8);

  var output = [[
    "Horizon",
    "Algorithm",
    "Temperature MAE (°C)",
    "Humidity MAE (pp)",
    "Matched Cases"
  ]];

  for (var h = 0; h < horizons.length; h++) {

    var fixedTempError = 0;
    var fixedHumError = 0;
    var adaptiveTempError = 0;
    var adaptiveHumError = 0;
    var count = 0;

    // Evaluate the latest 20% of historical data
    for (var i = start; i < data.length; i++) {

      var window = mpForecastWindow(data, i);

      if (window.length < 6) continue;

      var targetTime = data[i][0].getTime()
        + horizons[h] * 3600000;

      // Find actual sensor reading near the forecast timestamp
      var actual = null;
      var bestGap = Infinity;

      for (var j = i + 1; j < data.length; j++) {

        var gap = data[j][0].getTime() - targetTime;

        if (gap > 300000) break;

        if (Math.abs(gap) <= 300000 &&
            Math.abs(gap) < bestGap) {

          actual = data[j];
          bestGap = Math.abs(gap);
        }
      }

      if (actual === null) continue;

      // Fixed EMA with alpha = 0.3
      var fixedTemp = window[0][1];
      var fixedHum = window[0][2];

      for (var k = 1; k < window.length; k++) {

        fixedTemp = 0.3 * window[k][1]
          + 0.7 * fixedTemp;

        fixedHum = 0.3 * window[k][2]
          + 0.7 * fixedHum;
      }

      // Adaptive EMA
      var adaptiveTemp = mpAdaptiveEMA(window, 1);
      var adaptiveHum = mpAdaptiveEMA(window, 2);

      // Calculate absolute forecast errors
      fixedTempError += Math.abs(actual[1] - fixedTemp);
      fixedHumError += Math.abs(actual[2] - fixedHum);

      adaptiveTempError += Math.abs(
        actual[1] - adaptiveTemp.value
      );

      adaptiveHumError += Math.abs(
        actual[2] - adaptiveHum.value
      );

      count++;
    }

    // Calculate Fixed EMA MAE
    output.push([
      horizons[h] + " Hour(s)",
      "Fixed EMA",
      count > 0 ? fixedTempError / count : "",
      count > 0 ? fixedHumError / count : "",
      count
    ]);

    // Calculate Adaptive EMA MAE
    output.push([
      horizons[h] + " Hour(s)",
      "Adaptive EMA",
      count > 0 ? adaptiveTempError / count : "",
      count > 0 ? adaptiveHumError / count : "",
      count
    ]);
  }

  // Save accuracy comparison results
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("EMA Validation");

  if (!sheet) {
    sheet = ss.insertSheet("EMA Validation");
  }

  sheet.clearContents();

  sheet.getRange(1, 1, output.length, 5)
    .setValues(output);

  sheet.getRange(1, 1, 1, 5)
    .setFontWeight("bold");

  sheet.getRange(2, 3, output.length - 1, 1)
    .setNumberFormat("0.000");

  sheet.getRange(2, 4, output.length - 1, 1)
    .setNumberFormat("0.000");

  sheet.setFrozenRows(1);

  Logger.log("EMA accuracy validation completed successfully");
}
