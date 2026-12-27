// 1. Connect to Groq API
function mpCallGroq(prompt) {

  // Get API key from Script Properties
  var apiKey = PropertiesService.getScriptProperties()
    .getProperty("GROQ_API_KEY");

  if (!apiKey) throw new Error("API key not found");

  var url = "https://api.groq.com/openai/v1/chat/completions";

  // Configure AI model and prompt
  var payload = {
    model: "openai/gpt-oss-20b",
    messages: [{role: "user", content: prompt}],
    temperature: 0.3,
    reasoning_effort: "low",
    reasoning_format: "hidden",
    max_completion_tokens: 1024
  };

  // Configure HTTP request
  var options = {
    method: "post",
    contentType: "application/json",
    headers: {Authorization: "Bearer " + apiKey},
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  // Send request and process response
  var response = UrlFetchApp.fetch(url, options);

  return mpProcessGroqResponse(response);
}


// Process Groq API response
function mpProcessGroqResponse(response) {

  var status = response.getResponseCode();

  if (status === 429) {
    throw new Error("API rate limit reached");
  }

  if (status !== 200) {
    throw new Error("Groq API error: " + status);
  }

  var result = JSON.parse(response.getContentText());
  var answer = result.choices[0].message.content;

  if (!answer) {
    throw new Error("No AI response received");
  }

  return answer;
}


// 2. Test Groq API
function mpTestGroqAPI() {

  // Send a simple prompt to test the connection
  Logger.log(mpCallGroq("Reply with one short sentence confirming the API works."));
}


// 3. Read and validate sensor data
function mpAIReadValidData() {

  // Access historical sensor readings
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Collected Data");

  if (!sheet || sheet.getLastRow() < 2) {
    throw new Error("No sensor data found");
  }

  var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
  var cleanData = [];

  // Filter invalid readings using existing PBL validation
  for (var i = 0; i < data.length; i++) {
    var row = data[i];

    if (row[0] instanceof Date &&
        row[0].getTime() <= Date.now() &&
        valid(row[1], row[2])) {
      cleanData.push(row);
    }
  }

  if (cleanData.length === 0) {
    throw new Error("No valid sensor data");
  }

  // Sort readings from oldest to newest
  cleanData.sort(function(a, b) {
    return a[0] - b[0];
  });

  return cleanData;
}


// 4. Save AI analysis
function mpSaveAIAnalysis(type, period, summary) {

  // Access or create the AI Analysis sheet
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("AI_Analysis") ||
              ss.getSheetByName("AI Analysis");

  if (!sheet) sheet = ss.insertSheet("AI_Analysis");

  // Create headers if the sheet is empty
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "Timestamp", "Analysis Type", "Analysis Period", "AI Summary"
    ]);
    sheet.getRange("A1:D1").setFontWeight("bold");
    sheet.setFrozenRows(1);
  }

  // Prevent AI text from becoming a formula
  if (summary.trim().charAt(0) === "=") summary = "'" + summary;

  // Save each analysis in one row
  sheet.appendRow([new Date(), type, period, summary]);

  // Format timestamp and summary
  var row = sheet.getLastRow();

  sheet.getRange(row, 1).setNumberFormat("dd/MM/yyyy HH:mm:ss");
  sheet.getRange(row, 4).setWrap(true);

  if (period instanceof Date) {
    sheet.getRange(row, 3).setNumberFormat("dd/MM/yyyy HH:mm:ss");
  }

  Logger.log(summary);
}


// 5. Real-time data analysis
function mpRealTimeAnalysis() {

  // Get the latest valid sensor reading
  var data = mpAIReadValidData();
  var latest = data[data.length - 1];

  // Calculate reading age in minutes
  var age = (Date.now() - latest[0].getTime()) / 60000;
  var type = "Real-time Analysis";

  if (age > 30) type = "Historical Reading Analysis";

  // Prepare AI prompt
  var prompt =
    "Temperature: " + latest[1] + " degrees Celsius.\n" +
    "Humidity: " + latest[2] + "%.\n" +
    "The sensor reading was recorded " + Math.round(age) + " minutes ago.\n" +
    "Analysis type: " + type + ".\n" +
    "Summarize the reading in 1 or 2 short sentences. " +
    "Treat readings as current unless the analysis type is Historical Reading Analysis. " +
    "Do not invent trends, thresholds or other information.";

  // Generate and save real-time analysis
  mpSaveAIAnalysis(type, latest[0], mpCallGroq(prompt));
}


// 6. Calculate trend statistics
function mpTrendStatistics(data, hours, endTime) {

  // Select readings within the required time period
  var startTime = endTime - hours * 3600000;
  var rows = [];

  for (var i = 0; i < data.length; i++) {
    var time = data[i][0].getTime();

    if (time > startTime && time <= endTime) {
      rows.push(data[i]);
    }
  }

  // Check data availability
  var count = rows.length;

  if (count < 2) {
    return {
      period: hours + " hours",
      validReadings: count,
      expectedReadings: hours * 6,
      status: "Insufficient data"
    };
  }

  // Initialize statistical values
  var totalT = 0, totalH = 0;
  var minT = rows[0][1], maxT = rows[0][1];
  var minH = rows[0][2], maxH = rows[0][2];

  // Calculate total, minimum and maximum values
  for (var i = 0; i < count; i++) {
    var t = rows[i][1];
    var h = rows[i][2];

    totalT += t;
    totalH += h;

    minT = Math.min(minT, t);
    maxT = Math.max(maxT, t);
    minH = Math.min(minH, h);
    maxH = Math.max(maxH, h);
  }

  // Get first and last readings for change calculation
  var first = rows[0];
  var last = rows[count - 1];

  // Return calculated statistics
  return {
    period: hours + " hours",
    validReadings: count,
    expectedReadings: hours * 6,
    firstReading: first[0],
    lastReading: last[0],
    minTemperature: minT,
    maxTemperature: maxT,
    averageTemperature: (totalT / count).toFixed(2),
    netTemperatureChangeC: (last[1] - first[1]).toFixed(2),
    minHumidity: minH,
    maxHumidity: maxH,
    averageHumidity: (totalH / count).toFixed(2),
    netHumidityChangePP: (last[2] - first[2]).toFixed(2)
  };
}

// 7. Trend analysis
function mpTrendAnalysis() {

  // Read historical sensor data
  var data = mpAIReadValidData();

  if (data.length < 2) throw new Error("Insufficient data");

  var endTime = data[data.length - 1][0].getTime();

  // Calculate statistics for 1, 6 and 24 hours
  var stats = [
    mpTrendStatistics(data, 1, endTime),
    mpTrendStatistics(data, 6, endTime),
    mpTrendStatistics(data, 24, endTime)
  ];

  // Prepare trend analysis prompt
  var prompt =
    "Analyze these sensor statistics:\n" +
    JSON.stringify(stats) + "\n" +
    "Use netTemperatureChangeC and netHumidityChangePP only " +
    "to describe changes within each period. " +
    "Do not invent first or last reading values. " +
    "Write four short lines:\n" +
    "1 Hour: Temperature and humidity changes.\n" +
    "6 Hours: Temperature and humidity changes.\n" +
    "24 Hours: Temperature and humidity changes.\n" +
    "Data Quality: Report valid and expected readings.\n" +
    "Use degrees Celsius for temperature changes " +
    "and percentage points for humidity changes. " +
    "Mention insufficient data when reported. " +
    "Use complete sentences. No future predictions.";

  // Format analysis period
  var periodEnd = Utilities.formatDate(
    new Date(endTime),
    SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(),
    "dd/MM/yyyy HH:mm:ss"
  );

  // Generate and save trend analysis
  mpSaveAIAnalysis(
    "Trend Analysis",
    "1h, 6h, 24h ending " + periodEnd,
    mpCallGroq(prompt)
  );
}

// 8. Predictive insights
function mpPredictiveInsights() {

  // Access adaptive EMA forecast data
  var sheet = SpreadsheetApp.getActiveSpreadsheet()
    .getSheetByName("Mini Forecast Data");

  if (!sheet || sheet.getLastRow() < 2) {
    throw new Error("No forecast data found");
  }

  var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 12).getValues();
  var generated = data[0][7];
  var forecasts = [];

  if (!(generated instanceof Date) || generated.getTime() > Date.now()) {
    throw new Error("Invalid forecast generation time");
  }

  // Select forecasts for 1, 6 and 24 hours
  for (var i = 0; i < data.length; i++) {

    var row = data[i];

    if (row[0] instanceof Date &&
        row[7] instanceof Date &&
        row[7].getTime() === generated.getTime()) {

      var hours = row[8];

      if ((hours === 1 || hours === 6 || hours === 24) &&
          Number.isFinite(row[1]) && Number.isFinite(row[4])) {

        forecasts.push({
          horizon: hours + " hours",
          predictedTime: row[0],
          temperature: row[1],
          humidity: row[4],
          expired: row[0].getTime() <= Date.now()
        });
      }
    }
  }

  if (forecasts.length === 0) throw new Error("No suitable forecasts");

  // Read the latest actual sensor reading
  var readings = mpAIReadValidData();
  var latest = readings[readings.length - 1];
  var age = Math.round((Date.now() - latest[0].getTime()) / 60000);

  // Combine actual readings and forecast results
  var prompt =
    "Latest reading [timestamp, temperature, humidity]:\n" +
    JSON.stringify(latest) + "\n" +
    "Forecast data:\n" + JSON.stringify(forecasts) + "\n" +
    "Temperature is in Celsius and humidity is in percent. " +
    "Write three short plain-text lines without Markdown:\n" +
    "1 Hour: Explain the forecast.\n" +
    "6 Hours: Explain the forecast.\n" +
    "24 Hours: Explain the forecast.\n" +
    "Horizons are measured from the original sensor reading used for forecasting. Use the supplied forecast values only. " +
    "Compare future forecasts with the latest reading using higher, lower or unchanged. " +
    "For an expired forecast, state only that it is expired. State if a forecast is unavailable. " +
    "Do not make claims about forecast accuracy or acceptable ranges.";

  // Generate and save predictive insights
  var period = Utilities.formatDate(
    generated,
    SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(),
    "dd/MM/yyyy HH:mm:ss"
  );

  mpSaveAIAnalysis(
    "Predictive Insights",
    "1h, 6h, 24h generated " + period,
    mpCallGroq(prompt)
  );
}

// 9. Generate AI report
function mpGenerateReport(type, hours) {

  // Calculate statistics for the reporting period
  var data = mpAIReadValidData();
  var stats = mpTrendStatistics(data, hours, Date.now());

  // Prepare summary report prompt
  var prompt =
    "Generate a " + type + ":\n" +
    JSON.stringify(stats) + "\n" +
    "Temperature is measured in Celsius and humidity in percent. " +
    "Net changes are from the first to last readings within the same period. " +
    "Humidity change is measured in percentage points. " +
    "Do not compare with previous days or weeks. " +
    "Write three short lines:\n" +
    "Temperature: Summarize the supplied temperature statistics.\n" +
    "Humidity: Summarize the supplied humidity statistics.\n" +
    "Data Quality: Report valid readings out of expected readings.\n" +
    "Mention insufficient data when applicable. " +
    "Do not invent readings or causes of missing data. " +
    "Use actual information and simple English.";

  // Generate and save report
  mpSaveAIAnalysis(type, "Last " + hours + " hours", mpCallGroq(prompt));
}


// 10. Daily summary
function mpDailySummary() {

  // Generate report for the last 24 hours
  mpGenerateReport("Daily Summary", 24);
}


// 11. Weekly summary
function mpWeeklySummary() {

  // Generate report for the last 7 days
  mpGenerateReport("Weekly Summary", 168);
}


// 12. Enable automatic reporting
function mpEnableAIReports() {

  // Remove duplicate AI reporting triggers
  var triggers = ScriptApp.getProjectTriggers();

  for (var i = 0; i < triggers.length; i++) {
    var name = triggers[i].getHandlerFunction();

    if (name === "mpDailySummary" || name === "mpWeeklySummary") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  // Schedule daily reports at around 8 AM
  ScriptApp.newTrigger("mpDailySummary")
    .timeBased().everyDays(1).atHour(8)
    .inTimezone("Asia/Kuala_Lumpur").create();

  // Schedule weekly reports every Monday
  ScriptApp.newTrigger("mpWeeklySummary")
    .timeBased().everyWeeks(1)
    .onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8)
    .inTimezone("Asia/Kuala_Lumpur").create();

  Logger.log("Automated AI reporting enabled");
}

// 13. Enable automatic real-time AI analysis
function mpEnableRealTimeAnalysis() {

  // Remove duplicate real-time analysis triggers
  var triggers = ScriptApp.getProjectTriggers();

  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "mpRealTimeAnalysis") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  // Schedule AI analysis every 30 minutes
  ScriptApp.newTrigger("mpRealTimeAnalysis")
    .timeBased()
    .everyMinutes(30)
    .create();

  Logger.log("Automatic real-time AI analysis enabled");
}