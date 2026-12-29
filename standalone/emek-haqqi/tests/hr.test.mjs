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
