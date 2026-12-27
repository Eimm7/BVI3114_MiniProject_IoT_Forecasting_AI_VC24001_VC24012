// 1. Get historical readings within the last 24 hours
function mpForecastWindow(data, index) {
  var start = index;
  var cutoff = data[index][0].getTime() - 86400000;

  while (start > 0 && data[start - 1][0].getTime() > cutoff) {
    start--;
  }

  return data.slice(start, index + 1);
}

// 2. Select the best EMA smoothing factor
function mpAdaptiveEMA(data, column) {
  var alphas = [0.3, 0.1, 0.5];
  var bestMAE = Infinity;
  var bestAlpha = 0.3;
  var bestEMA = 0;

  // Test each smoothing factor
  for (var a = 0; a < alphas.length; a++) {
    var alpha = alphas[a];
    var ema = data[0][column];
    var error = 0;
    var count = 0;

    for (var i = 1; i < data.length; i++) {
      var gap = (data[i][0] - data[i - 1][0]) / 60000;

      // Evaluate readings with suitable sampling intervals
      if (gap >= 5 && gap <= 15) {
        error += Math.abs(data[i][column] - ema);
        count++;
      }

      // Update EMA using the latest reading
      ema = alpha * data[i][column] + (1 - alpha) * ema;
    }

    var mae = count > 0 ? error / count : Infinity;

    // Select lowest MAE or retain default alpha
    if (a === 0 || (count >= 5 && mae < bestMAE)) {
      bestMAE = mae;
      bestAlpha = alpha;
      bestEMA = ema;
    }
  }

  return { value: bestEMA, alpha: bestAlpha };
}

// 3. Calculate estimated 95% prediction interval
function mpForecastInterval(errors, forecast) {

  // Require enough historical forecast errors
  if (errors.length < 40) return ["", ""];

  errors.sort(function(a, b) {
    return a - b;
  });

  // Estimate lower and upper error percentiles
  var lower = Math.floor((errors.length - 1) * 0.025);
  var upper = Math.ceil((errors.length - 1) * 0.975);

  return [
    forecast + errors[lower],
    forecast + errors[upper]
  ];
}

// 4. Generate adaptive temperature and humidity forecasts
function mpGenerateMiniForecasts() {
  var now = new Date();
  var data = mpAIReadValidData().filter(function(r) {
    return r[0] <= now;
  });

  if (data.length < 6) {
    throw new Error("Insufficient sensor data");
  }

  // Check latest sensor reading
  var latest = data[data.length - 1];

  if (now - latest[0] > 30 * 60000) {
    throw new Error("Sensor data is outdated");
  }

  var horizons = [1, 6, 24];
  var tempErrors = [[], [], []];
  var humidErrors = [[], [], []];

  // Evaluate historical forecasts using the last 20% of data
  for (var i = Math.floor(data.length * 0.8);
       i < data.length - 1; i++) {

    var history = mpForecastWindow(data, i);

    if (history.length < 6) continue;

    var temp = mpAdaptiveEMA(history, 1);
    var humid = mpAdaptiveEMA(history, 2);

    // Match forecasts with actual sensor readings
    for (var h = 0; h < horizons.length; h++) {
      var target = data[i][0].getTime() +
                   horizons[h] * 3600000;

      var actual = mpFindActualReading(data, i, target);

      if (!actual) continue;

      tempErrors[h].push(actual[1] - temp.value);
      humidErrors[h].push(actual[2] - humid.value);
    }
  }

  // Calculate current adaptive EMA forecasts
  var history = mpForecastWindow(data, data.length - 1);

  if (history.length < 6) {
    throw new Error("Insufficient recent readings");
  }

  var temp = mpAdaptiveEMA(history, 1);
  var humid = mpAdaptiveEMA(history, 2);

  // Prepare forecast table
  var output = [[
    "Timestamp",
    "Forecast Temperature",
    "Temperature Upper",
    "Temperature Lower",
    "Forecast Humidity",
    "Humidity Upper",
    "Humidity Lower",
    "Generated At",
    "Horizon (Hours)",
    "Temperature Alpha",
    "Humidity Alpha",
    "Matched Cases"
  ]];

  // Generate predictions for each time horizon
  for (var h = 0; h < horizons.length; h++) {
    var target = new Date(
      latest[0].getTime() + horizons[h] * 3600000
    );

    var t = mpForecastInterval(tempErrors[h], temp.value);
    var hum = mpForecastInterval(humidErrors[h], humid.value);

    output.push([
      target,
      temp.value,
      t[1],
      t[0],
      humid.value,
      hum[1],
      hum[0],
      now,
      horizons[h],
      temp.alpha,
      humid.alpha,
      tempErrors[h].length
    ]);
  }

  // Create separate mini project forecast sheet
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Mini Forecast Data");

  if (!sheet) sheet = ss.insertSheet("Mini Forecast Data");

  sheet.clearContents();

   // Save forecast results
  sheet.getRange(1, 1, output.length, 12).setValues(output);

  // Format headers
  sheet.getRange(1, 1, 1, 12).setFontWeight("bold");

  // Format timestamps
  sheet.getRange(2, 1, 3, 1)
    .setNumberFormat("dd/MM/yyyy HH:mm:ss");

  sheet.getRange(2, 8, 3, 1)
    .setNumberFormat("dd/MM/yyyy HH:mm:ss");

  // Format each forecast column separately
  for (var c = 2; c <= 7; c++) {
    sheet.getRange(2, c, 3, 1).setNumberFormat("0.00");
  }

  sheet.setFrozenRows(1);

  Logger.log("Adaptive EMA forecasts generated successfully");
}

// 5. Enable automatic hourly mini project forecasting
function mpEnableMiniForecasts() {

  // Remove duplicate mini project forecasting triggers
  var triggers = ScriptApp.getProjectTriggers();

  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "mpGenerateMiniForecasts") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  // Schedule automatic hourly forecasting
  ScriptApp.newTrigger("mpGenerateMiniForecasts")
    .timeBased()
    .everyHours(1)
    .create();

  Logger.log("Automatic hourly adaptive EMA forecasting enabled");
}
