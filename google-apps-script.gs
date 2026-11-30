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
    const sheet = SpreadsheetApp
      .openById(properties.getProperty("RESULTS_SPREADSHEET_ID") ||
        "1DQKketDHjco_qsyc4jTFfALkXLomlij_srDC5gf0JyA")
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
      sheetText(data.writtenResponse || data.writingResponseText)
    ];

    if (data.integrity && data.integrity.version === 1) {
      const attemptId = typeof data.attemptId === "string" ? data.attemptId : "";
      const firstNewColumn = headers.length + 1;
      const existingIntegrityHeaders = headers.slice();
      for (const [heading, field] of INTEGRITY_FIELDS) {
        const matches = existingIntegrityHeaders.filter(header => header === heading);
        if (matches.length > 1) throw new Error("Duplicate integrity column: " + heading);
        let index = headers.indexOf(heading);
        if (index === -1) {
          index = headers.length;
          headers.push(heading);
        }
        const value = field === "attemptId" ? attemptId : data.integrity[field];
        row[index] = typeof value === "number" && Number.isFinite(value) ? value : sheetText(value);
      }

      const attemptColumn = headers.indexOf("Assessment attempt ID") + 1;
      if (attemptId && attemptColumn < firstNewColumn && sheet.getLastRow() > 1) {
        const previouslySaved = sheet.getRange(2, attemptColumn, sheet.getLastRow() - 1)
          .createTextFinder(attemptId).matchEntireCell(true).findNext();
        if (previouslySaved) return jsonResponse({ status: "success", integrityVersion: 1 });
      }

      const newHeaders = headers.slice(firstNewColumn - 1);
      if (newHeaders.length) {
        const extraColumns = headers.length - sheet.getMaxColumns();
        if (extraColumns > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), extraColumns);
        sheet.getRange(1, firstNewColumn, 1, newHeaders.length).setValues([newHeaders]);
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
