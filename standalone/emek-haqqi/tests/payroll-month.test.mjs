import test from "node:test";
import assert from "node:assert/strict";
import { newEmployee, emptyMonth, normalizeDb } from "../src/lib/model.ts";
import { payForMonth, employedIn, totalsOf } from "../src/lib/payroll-month.ts";

const person = (over = {}) => ({ ...newEmployee(), name: "Test", startDate: "2020-01-01", salary: 1500, salaryType: "gross", ...over });

test("a full month: gross, tax and net are those of the salary calculator", () => {
  const r = payForMonth(person(), "2026-03", emptyMonth());
  assert.equal(r.result.gross, 1500);
  assert.equal(r.result.incomeTax, 39);
  assert.equal(r.result.net, 1287.5);
  assert.equal(r.result.toPay, 1287.5);
});

test("unpaid days lower the pay in proportion to the working days of the month", () => {
  const data = emptyMonth();
  data.marks.x = { "2026-03-02": "unpaid", "2026-03-03": "unpaid" };
  const e = person({ id: "x" });
  const r = payForMonth(e, "2026-03", data);
  assert.equal(r.result.unpaidDays, 2);
  assert.ok(r.result.gross < 1500 && r.result.gross > 1000);
  assert.equal(Math.round((r.result.gross / 1500) * r.result.normDays), r.result.normDays - 2);
});

test("a net salary is converted to gross; the employer cost is above the gross", () => {
  const r = payForMonth(person({ salary: 1287.5, salaryType: "net" }), "2026-03", emptyMonth());
  assert.ok(Math.abs(r.gross - 1500) <= 0.01);
  assert.ok(r.result.employerCost > r.result.gross);
});

test("a person who started in the middle of the month is paid from the start day; one who left earlier is not in the month", () => {
  const mid = payForMonth(person({ startDate: "2026-03-16" }), "2026-03", emptyMonth());
  assert.ok(mid.result.gross < 1500 && mid.result.gross > 0);
  assert.equal(employedIn(person({ status: "left", endDate: "2026-02-10" }), "2026-03"), false);
  assert.equal(employedIn(person({ startDate: "2026-04-01" }), "2026-03"), false);
  assert.equal(employedIn(person(), "2026-03"), true);
});

test("annual leave is paid from the average and counted in the gross; the average is flagged when it is only estimated", () => {
  const data = emptyMonth();
  data.marks.y = Object.fromEntries(["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06"].map((d) => [d, "annual"]));
  const r = payForMonth(person({ id: "y" }), "2026-03", data);
  assert.ok(r.result.vacationDays > 0);
  assert.equal(r.estimatedAverage, true);
  data.average.y = 1500;
  assert.equal(payForMonth(person({ id: "y" }), "2026-03", data).estimatedAverage, false);
});

test("sickness days are paid by insurance (benefit), not by the payroll", () => {
  const data = emptyMonth();
  data.marks.z = { "2026-03-02": "sick", "2026-03-03": "sick", "2026-03-04": "sick" };
  const r = payForMonth(person({ id: "z" }), "2026-03", data);
  assert.equal(r.result.benefitDays, 3);
  assert.ok(r.result.benefitAmount > 0);
});

test("totals add the rows", () => {
  const rows = [payForMonth(person(), "2026-03"), payForMonth(person({ salary: 2000 }), "2026-03")];
  const t = totalsOf(rows);
  assert.equal(t.gross, rows[0].result.gross + rows[1].result.gross);
  assert.ok(t.employerCost > t.gross);
});

test("a damaged data file is repaired field by field instead of breaking the program", () => {
  const db = normalizeDb({ employees: [{ name: "A", salary: "abc", weekHours: 17, status: "weird" }, null], months: { bad: {}, "2026-03": { marks: { a: { "2026-03-02": "sick" } } } }, company: { payDay: 99 } });
  assert.equal(db.employees.length, 2);
  assert.equal(db.employees[0].salary, 0);
  assert.equal(db.employees[0].weekHours, 40);
  assert.equal(db.employees[0].status, "active");
  assert.deepEqual(Object.keys(db.months), ["2026-03"]);
  assert.equal(db.company.payDay, 31);
});
