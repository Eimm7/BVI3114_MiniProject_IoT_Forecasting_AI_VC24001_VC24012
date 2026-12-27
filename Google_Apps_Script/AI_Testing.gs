// Test Groq API reliability and response time
function mpTestAIResponseTime() {

  var trials = 3;
  var successful = 0;
  var totalTime = 0;

  for (var i = 1; i <= trials; i++) {

    var start = Date.now();

    try {

      var response = mpCallGroq(
        "Reply with exactly: API connection successful."
      );

      var duration = (Date.now() - start) / 1000;

      if (!response || !response.trim()) {
        throw new Error("Empty API response");
      }

      successful++;
      totalTime += duration;

      Logger.log(
        "Trial " + i + ": SUCCESS | " +
        duration.toFixed(2) + " seconds"
      );

    } catch (error) {

      Logger.log(
        "Trial " + i + ": FAILED | " +
        error.message
      );
    }
  }

  Logger.log(
    "Success rate: " + successful + "/" + trials +
    " (" + (successful / trials * 100).toFixed(1) + "%)"
  );

  if (successful > 0) {

    Logger.log(
      "Average response time: " +
      (totalTime / successful).toFixed(2) + " seconds"
    );
  }
}

// Verify AI trend analysis against actual sensor data
function mpValidateTrendAnalysis() {

  var data = mpAIReadValidData();

  // Match the AI analysis period
  var endTime = new Date("2026-12-27T21:23:59+08:00");

  var periods = [1, 6, 24];

  for (var i = 0; i < periods.length; i++) {

    var hours = periods[i];

    var startTime = new Date(
      endTime.getTime() - hours * 3600000
    );

    var readings = data.filter(function(row) {
      return row[0] > startTime && row[0] <= endTime;
    });

    if (readings.length < 2) {
      Logger.log(hours + " Hour(s): Insufficient data");
      continue;
    }

    var first = readings[0];
    var last = readings[readings.length - 1];

    var tempChange = last[1] - first[1];
    var humChange = last[2] - first[2];

    Logger.log(
      hours + " Hour(s) | " +
      "Temperature change: " + tempChange.toFixed(2) +
      " °C | Humidity change: " + humChange.toFixed(2) +
      " pp | Valid readings: " +
      readings.length + "/" + (hours * 6)
    );
  }
}

// Validate daily and weekly AI summaries
function mpValidateAISummaries() {

  var data = mpAIReadValidData();

  var reports = [
    {
      name: "Daily Summary",
      hours: 24,
      end: new Date("2026-12-27T21:37:00+08:00")
    },
    {
      name: "Weekly Summary",
      hours: 168,
      end: new Date("2026-12-27T21:37:41+08:00")
    }
  ];

  for (var r = 0; r < reports.length; r++) {

    var report = reports[r];

    var start = new Date(
      report.end.getTime() - report.hours * 3600000
    );

    var readings = data.filter(function(row) {
      return row[0] > start && row[0] <= report.end;
    });

    if (readings.length < 2) {
      Logger.log(report.name + ": Insufficient data");
      continue;
    }

    Logger.log("=== " + report.name + " ===");

    for (var col = 1; col <= 2; col++) {

      var values = readings.map(function(row) {
        return row[col];
      });

      var min = Math.min.apply(null, values);
      var max = Math.max.apply(null, values);

      var sum = values.reduce(function(a, b) {
        return a + b;
      }, 0);

      var average = sum / values.length;
      var change = values[values.length - 1] - values[0];

      var parameter = col === 1
        ? "Temperature"
        : "Humidity";

      Logger.log(
        parameter +
        " | Min: " + min.toFixed(2) +
        " | Max: " + max.toFixed(2) +
        " | Avg: " + average.toFixed(2) +
        " | Net change: " + change.toFixed(2)
      );
    }

    Logger.log(
      "Valid readings: " +
      readings.length + "/" + (report.hours * 6)
    );
  }
}

// Test API error handling using simulated responses
function mpTestAPIErrorHandling() {

  var tests = [
    [401, "", "Groq API error: 401"],
    [429, "", "API rate limit reached"],
    [503, "", "Groq API error: 503"],
    [200, "", "No AI response received"],
    [200, "API recovered successfully", "API recovered successfully"]
  ];

  var passed = 0;

  for (var i = 0; i < tests.length; i++) {

    var status = tests[i][0];
    var content = tests[i][1];
    var expected = tests[i][2];

    // Create simulated HTTP response
    var response = {
      getResponseCode: function() {
        return status;
      },
      getContentText: function() {
        return JSON.stringify({
          choices: [{
            message: {content: content}
          }]
        });
      }
    };

    var actual;

    try {
      actual = mpProcessGroqResponse(response);
    } catch (error) {
      actual = error.message;
    }

    var success = actual === expected;

    if (success) passed++;

    Logger.log(
      "HTTP " + status + " | " + actual +
      " | " + (success ? "PASS" : "FAIL")
    );
  }

  Logger.log(
    "Error handling test: " + passed +
    "/" + tests.length + " passed"
  );
}
