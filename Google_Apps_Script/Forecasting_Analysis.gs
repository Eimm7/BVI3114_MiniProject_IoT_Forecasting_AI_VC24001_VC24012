// 1. Check historical data
function mpCheckForecastData() {

  var data = mpAIReadValidData();
  var currentRun = 1;
  var longestRun = 1;

  // Check continuous sensor readings
  for (var i = 1; i < data.length; i++) {
    var gap = (data[i][0] - data[i - 1][0]) / 60000;

    if (gap >= 5 && gap <= 15) {
      currentRun++;
    } else {
      currentRun = 1;
    }

    longestRun = Math.max(longestRun, currentRun);
  }

  Logger.log("Total valid readings: " + data.length);
  Logger.log("First reading: " + data[0][0]);
  Logger.log("Latest reading: " + data[data.length - 1][0]);
  Logger.log("Longest continuous readings: " + longestRun);
}


// 2. Calculate Simple Moving Average
function mpCalculateSMA(values) {

  var total = 0;

  // Calculate average of the last 6 readings
  for (var i = values.length - 6; i < values.length; i++) {
    total += values[i];
  }

  return total / 6;
}


// 3. Calculate Linear Regression forecast
function mpLinearRegression(data, column, targetTime) {

  var n = data.length;
  var sumX = 0, sumY = 0;
  var sumXY = 0, sumXX = 0;

  // Calculate regression values using actual timestamps
  for (var i = 0; i < n; i++) {
    var x = (data[i][0] - data[0][0]) / 3600000;
    var y = data[i][column];

    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }

  var denominator = n * sumXX - sumX * sumX;

  if (denominator === 0) return sumY / n;

  // Calculate slope and intercept
  var slope = (n * sumXY - sumX * sumY) / denominator;
  var intercept = (sumY - slope * sumX) / n;

  // Predict value at the target time
  var targetX = (targetTime - data[0][0].getTime()) / 3600000;

  return intercept + slope * targetX;
}


// 4. Find actual reading near the forecast target
function mpFindActualReading(data, index, targetTime) {

  var actual = null;
  var bestDifference = 5 * 60000;

  // Search within 5 minutes of the target time
  for (var i = index + 1; i < data.length; i++) {
    var time = data[i][0].getTime();
    var difference = Math.abs(time - targetTime);

    if (time > targetTime + 5 * 60000) break;

    if (difference <= bestDifference) {
      actual = data[i];
      bestDifference = difference;
    }
  }

  return actual;
}


// 5. Compare forecasting algorithms
function mpCompareForecastAlgorithms() {

  var data = mpAIReadValidData();
  var models = ["SMA", "EMA", "Linear Regression"];
  var horizons = [1, 6, 24];

  // Use the latest 20% of readings as evaluation origins
  var start = Math.floor(data.length * 0.8);

  var output = [[
    "Horizon",
    "Algorithm",
    "Temperature MAE (°C)",
    "Humidity MAE (pp)",
    "Matched Cases",
    "Status"
  ]];

  // Evaluate each forecasting horizon
  for (var h = 0; h < horizons.length; h++) {

    var totalTempError = [0, 0, 0];
    var totalHumidError = [0, 0, 0];
    var count = 0;

    for (var i = start; i < data.length; i++) {

      var time = data[i][0].getTime();
      var targetTime = time + horizons[h] * 3600000;

      // Find the actual future reading
      var actual = mpFindActualReading(data, i, targetTime);

      if (!actual) continue;

      // Select historical data from the previous 24 hours
      var from = i;
      var cutoff = time - 24 * 3600000;

      while (from > 0 && data[from - 1][0].getTime() >= cutoff) {
        from--;
      }

      var history = data.slice(from, i + 1);

      if (history.length < 6) continue;

      var temperatures = [];
      var humidities = [];

      // Separate temperature and humidity
      for (var j = 0; j < history.length; j++) {
        temperatures.push(history[j][1]);
        humidities.push(history[j][2]);
      }

      // Generate temperature predictions
      var tempPredictions = [
        mpCalculateSMA(temperatures),
        calculateEMA(temperatures, 0.3),
        mpLinearRegression(history, 1, targetTime)
      ];

      // Generate humidity predictions
      var humidPredictions = [
        mpCalculateSMA(humidities),
        calculateEMA(humidities, 0.3),
        mpLinearRegression(history, 2, targetTime)
      ];

      // Calculate absolute errors
      for (var m = 0; m < models.length; m++) {
        totalTempError[m] += Math.abs(actual[1] - tempPredictions[m]);
        totalHumidError[m] += Math.abs(actual[2] - humidPredictions[m]);
      }

      count++;
    }

    // Calculate MAE for each algorithm
    for (var m = 0; m < models.length; m++) {

      var tempMAE = "";
      var humidMAE = "";
      var status = "Insufficient matched data";

      if (count > 0) {
        tempMAE = totalTempError[m] / count;
        humidMAE = totalHumidError[m] / count;
        status = "Evaluated";
      }

      output.push([
        horizons[h] + " Hour(s)",
        models[m],
        tempMAE,
        humidMAE,
        count,
        status
      ]);
    }

    // Record seasonal model evaluation status
    output.push([
      horizons[h] + " Hour(s)",
      "Holt-Winters",
      "",
      "",
      0,
      "Pending seasonal data evaluation"
    ]);
  }

  // Create algorithm comparison sheet
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Algorithm Comparison");

  if (!sheet) sheet = ss.insertSheet("Algorithm Comparison");

  // Save comparison results
  sheet.clearContents();
  sheet.getRange(1, 1, output.length, 6).setValues(output);

  sheet.getRange(1, 1, 1, 6).setFontWeight("bold");
  sheet.getRange(2, 3, output.length - 1, 2).setNumberFormat("0.000");

  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, 6);

  Logger.log("Algorithm comparison completed");
}

// Check continuous hourly data for seasonal forecasting
function mpCheckSeasonalData() {

  var data = mpAIReadValidData();
  var lastHour = -1;
  var currentRun = 0;
  var longestRun = 0;

  // Check available hourly intervals
  for (var i = 0; i < data.length; i++) {

    var hour = Math.floor(data[i][0].getTime() / 3600000);

    if (hour === lastHour) continue;

    if (hour === lastHour + 1) {
      currentRun++;
    } else {
      currentRun = 1;
    }

    longestRun = Math.max(longestRun, currentRun);
    lastHour = hour;
  }

  Logger.log("Longest continuous hourly intervals: " + longestRun);
}

// 7. Group sensor readings into hourly averages
function mpHourlyData(data) {

  var result = [];
  var currentHour = -1;
  var totalT = 0, totalH = 0, count = 0;

  // Calculate average readings for each hour
  for (var i = 0; i < data.length; i++) {

    var hour = Math.floor(data[i][0].getTime() / 3600000);

    // Skip the current incomplete hour
    if (hour >= Math.floor(Date.now() / 3600000)) continue;

    if (hour !== currentHour) {

      if (count > 0) {
        result.push([
          new Date(currentHour * 3600000),
          totalT / count,
          totalH / count
        ]);
      }

      currentHour = hour;
      totalT = 0;
      totalH = 0;
      count = 0;
    }

    totalT += data[i][1];
    totalH += data[i][2];
    count++;
  }

  // Save the final hourly average
  if (count > 0) {
    result.push([
      new Date(currentHour * 3600000),
      totalT / count,
      totalH / count
    ]);
  }

  return result;
}


// 8. Calculate Holt-Winters forecast
function mpHoltWinters(values, hours) {

  var alpha = 0.3;
  var beta = 0.1;
  var gamma = 0.1;
  var season = 24;

  var average1 = 0, average2 = 0;

  // Calculate averages for the first two daily cycles
  for (var i = 0; i < season; i++) {
    average1 += values[i];
    average2 += values[i + season];
  }

  average1 /= season;
  average2 /= season;

  // Initialize seasonal values
  var seasonal = [];

  for (var i = 0; i < season; i++) {
    seasonal[i] = (
      values[i] - average1 +
      values[i + season] - average2
    ) / 2;
  }

  // Initialize level and trend
  var level = values[47] - seasonal[23];
  var trend = (average2 - average1) / season;

  // Update level, trend and seasonal values
  for (var i = 48; i < values.length; i++) {

    var index = i % season;
    var previousLevel = level;

    level = alpha * (values[i] - seasonal[index]) +
            (1 - alpha) * (level + trend);

    trend = beta * (level - previousLevel) +
            (1 - beta) * trend;

    seasonal[index] = gamma * (values[i] - level) +
                      (1 - gamma) * seasonal[index];
  }

  // Generate seasonal forecast
  var nextSeason = (values.length - 1 + hours) % season;

  return level + hours * trend + seasonal[nextSeason];
}


// 9. Evaluate four algorithms using hourly data
function mpEvaluateSeasonalModels() {

  var data = mpHourlyData(mpAIReadValidData());
  var models = ["SMA", "EMA", "Linear Regression", "Holt-Winters"];
  var horizons = [1, 6, 24];

  var output = [[
    "Horizon", "Algorithm",
    "Temperature MAE (°C)", "Humidity MAE (pp)",
    "Matched Cases"
  ]];

  // Evaluate each forecasting horizon
  for (var h = 0; h < horizons.length; h++) {

    var tempError = [0, 0, 0, 0];
    var humidError = [0, 0, 0, 0];
    var count = 0;

    for (var i = 48; i < data.length; i++) {

      // Find continuous historical hours
      var from = i;

      while (from > 0 &&
             data[from][0] - data[from - 1][0] === 3600000) {
        from--;
      }

      var history = data.slice(from, i + 1);

      if (history.length < 49) continue;

      // Find actual hourly reading
      var target = data[i][0].getTime() + horizons[h] * 3600000;
      var actual = mpFindActualReading(data, i, target);

      if (!actual) continue;

      var temperatures = [];
      var humidities = [];

      for (var j = 0; j < history.length; j++) {
        temperatures.push(history[j][1]);
        humidities.push(history[j][2]);
      }

      // Generate predictions using four algorithms
      var temp = [
        mpCalculateSMA(temperatures),
        calculateEMA(temperatures, 0.3),
        mpLinearRegression(history, 1, target),
        mpHoltWinters(temperatures, horizons[h])
      ];

      var humid = [
        mpCalculateSMA(humidities),
        calculateEMA(humidities, 0.3),
        mpLinearRegression(history, 2, target),
        mpHoltWinters(humidities, horizons[h])
      ];

      // Calculate absolute errors
      for (var m = 0; m < models.length; m++) {
        tempError[m] += Math.abs(actual[1] - temp[m]);
        humidError[m] += Math.abs(actual[2] - humid[m]);
      }

      count++;
    }

    // Store MAE results
    for (var m = 0; m < models.length; m++) {
      output.push([
        horizons[h] + " Hour(s)",
        models[m],
        count > 0 ? tempError[m] / count : "",
        count > 0 ? humidError[m] / count : "",
        count
      ]);
    }
  }

  // Save seasonal comparison results
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Seasonal Comparison");

  if (!sheet) sheet = ss.insertSheet("Seasonal Comparison");

  sheet.clearContents();
  sheet.getRange(1, 1, output.length, 5).setValues(output);
  sheet.getRange(1, 1, 1, 5).setFontWeight("bold");
  sheet.getRange(2, 3, output.length - 1, 2).setNumberFormat("0.000");
  sheet.autoResizeColumns(1, 5);

  Logger.log("Seasonal comparison completed");
}