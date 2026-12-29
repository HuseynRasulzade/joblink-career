import test from "node:test";
import assert from "node:assert/strict";
import { emptyDb, newEmployee, normalizeDb } from "../src/lib/model.ts";
import { applyOrder, markLeave, nextOrderNumber } from "../src/lib/hr-effects.ts";
import { payForMonth } from "../src/lib/payroll-month.ts";
import { buildOrder } from "../src/lib/orders.ts";

const base = () => {
  const db = emptyDb();
  db.employees.push({ ...newEmployee(), id: "a", name: "Ali", startDate: "2020-01-01", salary: 1500, position: "Satıcı" });
  return db;
};
const order = (kind, values) => ({ id: "o", number: "1", kind, date: "2026-03-01", employeeId: "a", employeeName: "Ali", values, text: "", applied: false, appliedNote: "" });

test("a transfer order changes the card; a salary order changes the pay", () => {
  let r = applyOrder(base(), order("transfer", { newPosition: "Menecer", newDepartment: "Satış", salary: "2000", salaryType: "gross" }));
  assert.ok(!("error" in r));
  assert.equal(r.db.employees[0].position, "Menecer");
  assert.equal(r.db.employees[0].salary, 2000);
  r = applyOrder(base(), order("salary", { salary: "" }));
  assert.ok("error" in r);
});

test("a termination order closes the card and the month after is not paid", () => {
  const r = applyOrder(base(), order("termination", { from: "2026-03-10" }));
  assert.equal(r.db.employees[0].status, "left");
  const pay = payForMonth(r.db.employees[0], "2026-03", r.db.months["2026-03"]);
  assert.ok(pay.result.normDays < payForMonth({ ...r.db.employees[0], status: "active", endDate: "" }, "2026-03").result.normDays);
});

test("a vacation order marks only working days and the payroll pays it as leave", () => {
  const r = applyOrder(base(), order("vacation", { from: "2026-03-02", to: "2026-03-06" }));
  assert.match(r.note, /5 iş günü/);
  assert.equal(r.db.employees[0].vacationUsed, 5);
  const m = r.db.months["2026-03"].marks.a;
  assert.equal(Object.keys(m).length, 5);
  assert.ok(payForMonth(r.db.employees[0], "2026-03", r.db.months["2026-03"]).result.vacationDays > 0);
});

test("leave across a month end marks no rest days or holidays (30 March 2026 is a moved Novruz day)", () => {
  const { db, marked } = markLeave(base(), "a", "2026-03-30", "2026-04-03", "sick");
  assert.equal(marked, 4);
  assert.ok(db.months["2026-03"].marks.a["2026-03-31"]);
  assert.ok(db.months["2026-04"].marks.a["2026-04-01"]);
});

test("order texts are built for every kind and numbers do not repeat within a year", () => {
  const o = buildOrder({ kind: "vacation", number: "1", date: "2026-03-01", city: "Bakı", company: { name: "X" }, employee: { name: "Ali", position: "P", department: "" }, from: "2026-03-02", to: "2026-03-06" });
  assert.match(o.text, /Ali/);
  const a = nextOrderNumber([], "vacation", "2026-03-01", "a");
  const b = nextOrderNumber([order("vacation", {})].map((x) => ({ ...x, number: a })), "vacation", "2026-03-02", "a");
  assert.notEqual(a, b);
});

test("old data files without HR sections still load", () => {
  const db = normalizeDb({ employees: [{ name: "A" }] });
  assert.deepEqual(db.orders, []);
  assert.deepEqual(db.structure.departments, []);
  assert.equal(db.company.city, "Bakı");
});

import { snapshotFor, undoOrder } from "../src/lib/hr-effects.ts";
import { historyAverage } from "../src/lib/payroll-month.ts";
import { homeItems } from "../src/lib/home-items.ts";

test("an applied order can be taken back: card and marks return to what they were", () => {
  const db = base();
  const o = order("vacation", { from: "2026-03-02", to: "2026-03-06" });
  const undo = snapshotFor(db, o);
  const done = applyOrder(db, o).db;
  assert.equal(done.employees[0].vacationUsed, 5);
  const back = undoOrder(done, { ...o, undo });
  assert.equal(back.employees[0].vacationUsed, 0);
  assert.equal(back.months["2026-03"].marks.a, undefined);
  const t = order("transfer", { newPosition: "Menecer" });
  const after = applyOrder(db, t).db;
  assert.equal(undoOrder(after, { ...t, undo: snapshotFor(db, t) }).employees[0].position, "Satıcı");
});

test("the average pay for leave comes from the earlier months, counted from the hire month", () => {
  const db = base();
  db.employees[0].startDate = "2026-01-10";
  const a = historyAverage(db, db.employees[0], "2026-04");
  assert.equal(a.months, 3);
  assert.ok(a.average > 1000 && a.average < 1600);
  assert.equal(historyAverage(db, { ...db.employees[0], startDate: "2026-04-05" }, "2026-04"), null);
  assert.equal(historyAverage(base(), base().employees[0], "2026-04").months, 12);
});

test("the home page lists a probation that ends soon, a lapsed contract and missing data", () => {
  const db = base();
  db.employees[0].probationEnd = "2026-03-20";
  db.employees[0].contractEnd = "2026-02-01";
  const items = homeItems(db, "2026-03-10").map((i) => i.text).join("|");
  assert.match(items, /sınaq müddəti 20\.03\.2026/);
  assert.match(items, /müqavilənin müddəti 01\.02\.2026 tarixində bitib/);
  assert.match(items, /FİN, IBAN/);
});
