import test from "node:test";
import assert from "node:assert/strict";
import { calculateFromGross, calculateFromNet } from "../src/lib/salary.ts";
import { vacationEntitlement, termination, vat } from "../src/lib/hr-calc.ts";

test("gross 1500 (private sector): income tax 39, employee insurance 136 + 7.50 + 30, net 1287.50", () => {
  const r = calculateFromGross(1500, "private");
  assert.equal(r.incomeTax, 39);
  assert.equal(r.employeeSocial, 136);
  assert.equal(r.net, 1287.5);
});
test("net → gross → net returns the same amount", () => {
  const g = calculateFromNet(1287.5, "private");
  assert.ok(Math.abs(g.gross - 1500) <= 0.01); // the gross is found to the qəpik
  assert.ok(Math.abs(calculateFromGross(g.gross, "private").net - 1287.5) <= 0.01);
});
test("VAT 18% added and extracted", () => {
  assert.equal(vat(1000, "add").vat, 180);
  assert.equal(vat(1180, "extract").vat, 180);
});
test("the calculators run without any JobMatch module", () => {
  assert.ok(termination({ tenureYears: 5, averageMonthly: 1000, reason: "reduction" }).articles.length > 0);
  assert.ok(vacationEntitlement({ tenureYears: 6 }).articles.length > 0);
});
