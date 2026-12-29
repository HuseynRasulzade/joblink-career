import test from "node:test";
import assert from "node:assert/strict";
import { createXlsx } from "../src/lib/xlsx.ts";
import { readXlsx, parseCsv, cellDate } from "../src/lib/xlsx-read.ts";
import { SHEETS, applySheet, parseSheet, templateRows } from "../src/lib/sheets.ts";
import { allSheets } from "../src/lib/export-all.ts";
import { emptyDb, newEmployee } from "../src/lib/model.ts";
import { setCompanyCalendar, yearCalendar } from "../src/lib/calendar-az.ts";
import { createXlsxBook } from "../src/lib/xlsx.ts";

const roundtrip = (kind, rows) => readXlsx(createXlsx(SHEETS[kind].cols.map((c) => c.header), rows, "Vərəq"));

test("a workbook written by the program is read back, with Azerbaijani letters and numbers intact", () => {
  const rows = readXlsx(createXlsx(["Ad", "Maaş"], [["Əliyev Əli", 1500.5], ["Məmmədova Ş.", "900"]]));
  assert.deepEqual(rows, [["Ad", "Maaş"], ["Əliyev Əli", "1500.5"], ["Məmmədova Ş.", "900"]]);
});

test("dates are understood as typed, as ISO text and as Excel serial numbers", () => {
  assert.equal(cellDate("15.03.2024"), "2024-03-15");
  assert.equal(cellDate("2024-03-15"), "2024-03-15");
  assert.equal(cellDate("45366"), "2024-03-15");
  assert.equal(cellDate("abc"), "");
});

test("CSV with ; and quotes is read", () => {
  assert.deepEqual(parseCsv('Ad;Maaş\n"Əli; Veli";1500\n'), [["Ad", "Maaş"], ["Əli; Veli", "1500"]]);
});

test("the employee template's own example rows import without problems, and a second import updates instead of duplicating", () => {
  const t = templateRows("employees");
  const db = emptyDb();
  const parsed = parseSheet("employees", roundtrip("employees", t.rows), db);
  assert.deepEqual(parsed.issues, []);
  const a = applySheet("employees", parsed.items, db, "2026-03");
  assert.equal(a.db.employees.length, 1);
  assert.equal(a.db.employees[0].salary, 1500);
  const b = applySheet("employees", parsed.items, a.db, "2026-03");
  assert.equal(b.db.employees.length, 1);
  assert.match(b.note, /1 işçi yeniləndi/);
});

test("bad rows are reported with their line number and nothing else is lost", () => {
  const rows = [SHEETS.employees.cols.map((c) => c.header), ["Yaxşı", "", "", "", "", "01.01.2024", "1000"], ["Pis", "", "", "", "", "xx", "1000"], ["Pis2", "", "", "", "", "01.01.2024", "-5"], ["Pis3", "", "", "", "", "01.01.2024", "100", "", "", "AZ00"]];
  const p = parseSheet("employees", rows, emptyDb());
  assert.equal(p.items.length, 1);
  assert.equal(p.issues.length, 3);
  assert.match(p.issues[0], /Sətir 3/);
});

test("a file without the required columns is refused with a clear message", () => {
  const p = parseSheet("employees", [["A", "B"], ["x", "y"]], emptyDb());
  assert.equal(p.items.length, 0);
  assert.match(p.issues[0], /sütunlar tapılmadı/);
});

test("attendance, leave plan, shifts, payroll and calendar templates apply to the data", () => {
  let db = emptyDb();
  db.employees.push({ ...newEmployee(), id: "a", name: "Ali", fin: "AB12345", startDate: "2020-01-01", salary: 1500 });
  const run = (kind, rows) => { const p = parseSheet(kind, roundtrip(kind, rows), db); assert.deepEqual(p.issues, [], kind); const r = applySheet(kind, p.items, db, "2026-03"); db = r.db; return r.note; };
  assert.match(run("attendance", [["AB12345", "02.03.2026", "06.03.2026", "Əmək məzuniyyəti"]]), /5 iş günü/);
  assert.equal(Object.keys(db.months["2026-03"].marks.a).length, 5);
  run("leaveplan", [["Ali", "06.07.2026", "14", "təsdiq"]]);
  assert.equal(db.leavePlan[0].status, "approved");
  run("shifts", [["AB12345", "01.03.2026", "03.03.2026", "Gündüz"]]);
  assert.equal(Object.keys(db.shifts.days.a).length, 3);
  run("payroll", [["AB12345", "100", "", "4", "", "", "200", "Borc", "50"]]);
  assert.equal(db.months["2026-03"].inputs.a.bonus, 100);
  assert.equal(db.months["2026-03"].advances.a, 200);
  assert.equal(db.months["2026-03"].inputs.a.deductions[0].amount, 50);
  run("calendar", [["31.12.2026", "qeyri-iş", "Korporativ"]]);
  assert.equal(db.calendar.length, 1);
  run("staff", [["Satış", "", "Satıcı", "", "3", "1", "800", "1200", "", ""]]);
  run("structure", [["Satış", "Mağaza", "Satıcı"]]);
  assert.equal(db.staffPlan.length, 1);
  assert.deepEqual(db.structure.departments[0].sections, ["Mağaza"]);
});

test("unknown employees and reasons are reported", () => {
  const db = emptyDb();
  db.employees.push({ ...newEmployee(), name: "Ali", fin: "AB1" });
  const p = parseSheet("attendance", [SHEETS.attendance.cols.map((c) => c.header), ["Yoxdur", "02.03.2026", "03.03.2026", "Xəstəlik"], ["AB1", "02.03.2026", "03.03.2026", "Uçmaq"]], db);
  assert.equal(p.issues.length, 2);
});

test("the company's own day off removes a working day from its month", () => {
  const before = yearCalendar(2026)[11].workDays;
  setCompanyCalendar([{ day: "2026-12-15", kind: "off", label: "Korporativ" }]);
  assert.equal(yearCalendar(2026)[11].workDays, before - 1);
  setCompanyCalendar([]);
  assert.equal(yearCalendar(2026)[11].workDays, before);
});

test("the full export has a sheet for each part and opens as a workbook", () => {
  const db = emptyDb();
  db.employees.push({ ...newEmployee(), id: "a", name: "Ali", startDate: "2020-01-01", salary: 1500 });
  const sheets = allSheets(db);
  assert.ok(sheets.length >= 10);
  assert.ok(createXlsxBook(sheets).length > 1000);
  assert.deepEqual(readXlsx(createXlsxBook(sheets)).slice(0, 2).map((r) => r[0]), ["Ad soyad", "Ali"]);
});
