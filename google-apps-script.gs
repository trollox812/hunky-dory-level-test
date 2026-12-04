const RESULT_HEADERS = [
  "Timestamp", "Student Name", "Age", "Class", "Best Level", "Last Passed",
  "Level Failed", "A0 Score", "A1 Score", "A2 Score", "B1 Score", "B2 Score",
  "Cumulative %", "Written Response"
];

const INTEGRITY_FIELDS = [
  ["Assessment attempt ID", "attemptId"],
  ["Integrity status", "status"],
  ["Confirmed translation events", "confirmedTranslationEvents"],
  ["Suspected translation events", "suspectedTranslationEvents"],
  ["Translation warnings", "translationWarnings"],
  ["Copy attempts", "copyAttempts"],
  ["Writing paste attempts", "writingPasteAttempts"],
  ["Tab switches", "tabSwitches"],
  ["Assessment time away (ms)", "awayMilliseconds"],
  ["Assessment started (UTC)", "startedAt"],
  ["Assessment completed (UTC)", "completedAt"],
  ["Assessment duration (ms)", "durationMilliseconds"]
];

function doPost(e) {
  const lock = LockService.getScriptLock();

  try {
    const data = JSON.parse(e.postData.contents);
    lock.waitLock(30000);

    const properties = PropertiesService.getScriptProperties();
    const spreadsheetId = properties.getProperty("RESULTS_SPREADSHEET_ID");
    if (!spreadsheetId) throw new Error("Set the RESULTS_SPREADSHEET_ID script property.");

    const sheet = SpreadsheetApp.openById(spreadsheetId)
      .getSheetByName(properties.getProperty("RESULTS_SHEET_NAME") || "Sheet1");

    if (!sheet) throw new Error("Results sheet was not found.");

    const headerWidth = Math.max(sheet.getLastColumn(), RESULT_HEADERS.length);
    if (!sheet.getLastRow()) sheet.appendRow(RESULT_HEADERS);
    const headers = sheet.getRange(1, 1, 1, headerWidth).getValues()[0];

    if (!RESULT_HEADERS.every((header, index) => headers[index] === header)) {
      throw new Error("The existing results headers do not match the expected layout.");
    }

    const scores = { A0: "", A1: "", A2: "", B1: "", B2: "" };
    if (Array.isArray(data.roundScores)) {
      for (const round of data.roundScores) {
        const total = Number(round.total || 0);
        if (Object.prototype.hasOwnProperty.call(scores, round.levelCode) && total > 0) {
          scores[round.levelCode] = Math.round(Number(round.correct || 0) / total * 100) + "%";
        }
      }
    }

    const row = [
      new Date(),
      sheetText(data.studentName),
      data.age ? sheetText(data.age) : "",
      sheetText(data.class),
      sheetText(data.bestLevel),
      sheetText(data.lastPassed),
      sheetText(data.levelFailed),
      scores.A0, scores.A1, scores.A2, scores.B1, scores.B2,
      sheetText(data.cumulativePercent),
      sheetText(data.writtenResponse || data.writingResponseText || data.writingForMarking)
    ];

    if (data.integrity && data.integrity.version === 1) {
      const attemptId = typeof data.attemptId === "string" ? data.attemptId : "";
      const headings = INTEGRITY_FIELDS.map(([heading]) => heading);
      const firstIndex = headers.indexOf(headings[0]);
      const existingHeaderCount = headers.filter(heading => headings.includes(heading)).length;
      const initialise = existingHeaderCount === 0;
      if (!initialise && (firstIndex < RESULT_HEADERS.length ||
          existingHeaderCount !== headings.length ||
          !headings.every((heading, offset) => headers[firstIndex + offset] === heading))) {
        throw new Error("Existing integrity headings overlap with the new report layout.");
      }

      const startIndex = initialise ? headers.length : firstIndex;
      const attemptColumn = startIndex + 1;
      if (!initialise && attemptId && sheet.getLastRow() > 1) {
        const previouslySaved = sheet.getRange(2, attemptColumn, sheet.getLastRow() - 1)
          .createTextFinder(attemptId).matchEntireCell(true).findNext();
        if (previouslySaved) return jsonResponse({ status: "success", integrityVersion: 1 });
      }

      if (initialise) {
        const extraColumns = headers.length + headings.length - sheet.getMaxColumns();
        if (extraColumns > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), extraColumns);
        sheet.getRange(1, attemptColumn, 1, headings.length).setValues([headings]);
      }

      INTEGRITY_FIELDS.forEach(([, field], offset) => {
        const value = field === "attemptId" ? attemptId : data.integrity[field];
        row[startIndex + offset] =
          typeof value === "number" && Number.isFinite(value) ? value : sheetText(value);
      });
    }

    const diagnostics = data.technicalDiagnostics;
    if (diagnostics && diagnostics.version === 1 && Array.isArray(diagnostics.imageEvents) &&
        diagnostics.imageEvents.length && diagnostics.imageEvents.length <= 60) {
      const report = JSON.stringify(diagnostics);
      if (report.length <= 30000) {
        const heading = "Technical image diagnostics (JSON v1)";
        const firstIndex = headers.indexOf(heading);
        if (firstIndex === headers.lastIndexOf(heading)) {
          const column = firstIndex === -1 ? Math.max(sheet.getLastColumn(), row.length) + 1 : firstIndex + 1;
          if (firstIndex === -1) {
            const extraColumns = column - sheet.getMaxColumns();
            if (extraColumns > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), extraColumns);
            sheet.getRange(1, column).setValues([[heading]]);
          }
          row[column - 1] = report;
        }
      }
    }

    // Include empty cells for any staff columns between the original and new fields.
    sheet.appendRow(Array.from({ length: row.length }, (_, index) => row[index] ?? ""));
    SpreadsheetApp.flush();
    return jsonResponse({
      status: "success",
      ...(data.integrity && data.integrity.version === 1 ? { integrityVersion: 1 } : {})
    });
  } catch (error) {
    return jsonResponse({ status: "error", message: error.toString() });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function sheetText(value) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  if (typeof value === "number") return value;
  return /^[=+\-@]/.test(value.trimStart()) ? "'" + value : value;
}

function jsonResponse(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
