// Unit tests for the pure sheet rules: column guesses, next row, column letters, links, dropdown words.
const test = require("node:test");
const assert = require("node:assert/strict");
const { guessColumns, nextRowFrom, colLetter, sheetIdFrom, listOptions } = require("../sheet.js");

const HEADER = ["Company", "Role", "Status", "Applied", "Online Assessment", "Interview", "Offer", "Emailed", "Link"];

test("guesses all five columns from Charles's header row", () => {
  assert.deepEqual(guessColumns(HEADER), { company: 0, role: 1, date: 3, status: 2, link: 8 });
});

test("other date columns are never taken as the applied date", () => {
  assert.equal(guessColumns(["Company", "Role", "Interview Date", "Date Applied"]).date, 3);
});

test("a missing column stays empty instead of borrowing another", () => {
  const c = guessColumns(HEADER.slice(0, 8)); // no Link column yet
  assert.equal(c.link, null);
});

test("next row: after the last filled Company, Role or Link cell, ignoring checkbox-only rows", () => {
  const company = ["Waymo", "Tesla", "", "ViaSat"]; // rows 2-5
  const role = ["a", "b", "c"]; // rows 2-4
  const link = []; // empty column
  assert.equal(nextRowFrom([company, role, link]), 6);
  assert.equal(nextRowFrom([[], [], []]), 2);
  assert.equal(nextRowFrom([["x"], [], ["", "", "", "", "https://late.example/job"]]), 7);
});

test("column letters", () => {
  assert.equal(colLetter(0), "A");
  assert.equal(colLetter(8), "I");
  assert.equal(colLetter(26), "AA");
});

test("sheet link to ID", () => {
  assert.equal(sheetIdFrom("https://docs.google.com/spreadsheets/d/1cBQCxCiJz9sqL_3P5ZHLCiAGy1IbCL9TR8-JE-g8UdE/edit#gid=0"),
    "1cBQCxCiJz9sqL_3P5ZHLCiAGy1IbCL9TR8-JE-g8UdE");
  assert.equal(sheetIdFrom("not a link"), null);
});

test("dropdown words come from a plain list rule only", () => {
  const rule = { condition: { type: "ONE_OF_LIST", values: [{ userEnteredValue: "Applied" }, { userEnteredValue: "Offer" }] } };
  assert.deepEqual(listOptions(rule), ["Applied", "Offer"]);
  assert.deepEqual(listOptions({ condition: { type: "BOOLEAN" } }), []);
});
