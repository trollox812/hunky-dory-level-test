const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const relay = require("../api/submit-results.js");

const headers = [
  "Timestamp", "Student Name", "Age", "Class", "Best Level", "Last Passed",
  "Level Failed", "A0 Score", "A1 Score", "A2 Score", "B1 Score", "B2 Score",
  "Cumulative %", "Written Response", "Staff notes"
];
const history = ["Original timestamp", "Historical student", 11, "Year 6",
  "B1", "A2", "B1", "90%", "80%", "70%", "25%", "", "72%", "Sample", "Staff note"];

function mockAppsScript(rows) {
  let locked = false;
  let maxColumns = 26;
  const sheet = {
    getLastRow: () => rows.length,
    getLastColumn: () => Math.max(0, ...rows.map(row => row.length)),
    getMaxColumns: () => maxColumns,
    insertColumnsAfter: (column, count) => {
      assert.equal(column, maxColumns);
      maxColumns += count;
    },
    appendRow: row => {
      assert.equal(locked, true);
      assert.ok(row.length <= maxColumns);
      rows.push(Array.from(row));
    },
    getRange: (row, column, height, width = 1) => {
      const current = () => Array.from({ length: height }, (_, r) =>
        Array.from({ length: width }, (_, c) => rows[row - 1 + r]?.[column - 1 + c] ?? ""));
      return {
        getValues: current,
        setValues: values => {
          assert.equal(row, 1);
          assert.ok(column + width - 1 <= maxColumns);
          values[0].forEach((value, index) => { rows[0][column - 1 + index] = value; });
        },
        createTextFinder: text => ({
          matchEntireCell: exact => ({
            findNext: () => {
              assert.equal(exact, true);
              return current().flat().includes(text) ? {} : null;
            }
          })
        })
      };
    }
  };
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({
      waitLock: () => { locked = true; },
      hasLock: () => locked,
      releaseLock: () => { locked = false; }
    }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => ({
        RESULTS_SPREADSHEET_ID: "sandbox-only",
        RESULTS_SHEET_NAME: "Sandbox"
      })[key]
    }) },
    SpreadsheetApp: {
      openById: id => {
        assert.equal(id, "sandbox-only");
        return { getSheetByName: name => { assert.equal(name, "Sandbox"); return sheet; } };
      },
      flush: () => assert.equal(locked, true)
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: text => ({ setMimeType: () => JSON.parse(text) })
    }
  });
  vm.runInContext(fs.readFileSync("google-apps-script.gs", "utf8"), context);
  return data => {
    const result = context.doPost({ postData: { contents: JSON.stringify(data) } });
    assert.equal(locked, false);
    return result;
  };
}

const legacy = {
  studentName: "New student",
  age: 12,
  class: "Year 7",
  bestLevel: "A2",
  roundScores: [{ levelCode: "A2", correct: 3, total: 4 }],
  cumulativePercent: "75%",
  writtenResponse: "Legacy writing"
};
const next = {
  ...legacy,
  attemptId: "fixture-attempt",
  writtenResponse: undefined,
  writingForMarking: "Updated writing",
  integrity: {
    version: 1, status: "Review recommended", confirmedTranslationEvents: 0,
    suspectedTranslationEvents: 1, translationWarnings: 0, copyAttempts: 0,
    writingPasteAttempts: 0, tabSwitches: 0, awayMilliseconds: 0,
    startedAt: "2026-11-30T12:00:00Z", completedAt: "2026-11-30T12:20:00Z",
    durationMilliseconds: 1200000
  }
};

delete next.writtenResponse;

const rows = [headers.slice(), history.slice()];
const submit = mockAppsScript(rows);
assert.equal(submit(legacy).status, "success");
assert.deepEqual(rows[0], headers);
assert.equal(submit(next).integrityVersion, 1);
assert.equal(submit(next).integrityVersion, 1);
assert.equal(rows.length, 4);
assert.deepEqual(rows[0].slice(0, headers.length), headers);
assert.deepEqual(rows[1], history);
assert.equal(rows[2][13], "Legacy writing");
assert.equal(rows[3][9], "75%");
assert.equal(rows[3][13], "Updated writing");
assert.equal(rows[3][14], "");
assert.equal(rows[3][15], "fixture-attempt");
assert.equal(rows[3][16], "Review recommended");
assert.equal(rows[3][17], 0);
assert.equal(rows[3].at(-1), 1200000);
assert.equal(submit(legacy).status, "success");
assert.equal(rows[4].length, 14);
const diagnostics = {
  version: 1, browser: "Fixture Browser", omittedEvents: 0,
  imageEvents: [{ url: "https://example.invalid/assets/a0-reading-notices.jpg",
    section: "reading", level: "A0", attempt: 1, elapsedMilliseconds: 1300,
    outcome: "download error" }]
};
assert.equal(submit({ ...next, attemptId: "technical-attempt", technicalDiagnostics: diagnostics }).status,
  "success");
assert.equal(rows[0].at(-1), "Technical image diagnostics (JSON v1)");
assert.deepEqual(JSON.parse(rows.at(-1).at(-1)), diagnostics);
assert.equal(rows.at(-1)[16], "Review recommended");
assert.equal(rows[1].length, headers.length);
assert.equal(submit({ ...next, attemptId: "technical-attempt", technicalDiagnostics: diagnostics }).status,
  "success");
assert.equal(rows.length, 6);
const empty = [];
assert.equal(mockAppsScript(empty)(next).integrityVersion, 1);
assert.equal(empty[0].length, empty[1].length);
const changed = [["Unexpected schema"], history.slice()];
assert.equal(mockAppsScript(changed)(next).status, "error");
assert.deepEqual(changed, [["Unexpected schema"], history]);
console.log("Apps Script mock | legacy and updated rows, preserved headers, new sheet, retry and schema mismatch");

async function send(method, body) {
  const response = { setHeader() {}, end(value) { this.body = JSON.parse(value); } };
  await relay({ method, body }, response);
  return response;
}

(async () => {
  let upstreamCalls = 0;
  global.fetch = async (_url, options) => {
    upstreamCalls += 1;
    assert.deepEqual(JSON.parse(options.body), next);
    return new Response(JSON.stringify({ status: "success", integrityVersion: 1 }));
  };

  for (const environment of [undefined, "preview", "development"]) {
    if (environment) process.env.VERCEL_ENV = environment;
    else delete process.env.VERCEL_ENV;
    assert.deepEqual((await send("POST", next)).body, { status: "success", preview: true });
  }
  assert.equal(upstreamCalls, 0);

  process.env.VERCEL_ENV = "production";
  assert.equal((await send("GET")).statusCode, 405);
  const result = await send("POST", JSON.stringify(next));
  assert.equal(result.statusCode, 200, JSON.stringify(result.body));
  assert.equal(result.body.integrityVersion, 1);
  assert.equal(upstreamCalls, 1);
  console.log("Vercel relay mock | isolated preview and local requests, forwards production payload");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
