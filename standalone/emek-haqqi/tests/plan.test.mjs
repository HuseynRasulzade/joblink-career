import test from "node:test";
import assert from "node:assert/strict";
import { summarize, bandConflicts, checkSalary } from "../src/lib/staff-plan.ts";
import { checkShifts, checkCoverage, patternDays } from "../src/lib/shift-rules.ts";
import { shiftHours } from "../src/lib/shifts.ts";
import { normalizeDb } from "../src/lib/model.ts";

const unit = { id: "u", department: "Satış", section: "", position: "Satıcı", planned: 2, rate: 1, salaryMin: 800, salaryMax: 1200 };
const person = (id, gross, over = {}) => ({ id, name: id, department: "Satış", section: "", position: "Satıcı", gross, status: "active", ...over });

test("people fill the plan; free places, over-plan and unplaced people are counted", () => {
  const s = summarize([unit], [person("a", 900), person("b", 1000), person("c", 1000), person("d", 500, { position: "Fərraş", department: "Təmizlik" })]);
  assert.equal(s.rows[0].filled, 3);
  assert.equal(s.rows[0].free, -1);
  assert.equal(s.unplaced.length, 1);
  assert.equal(s.total.budget, 2400);
});

test("pay outside the band of the row is flagged", () => {
  assert.equal(bandConflicts([unit], [person("a", 900)]).length, 0);
  assert.equal(bandConflicts([unit], [person("a", 1500)])[0].side, "above");
  assert.match(checkSalary([unit], person("a", 0), 500), /Ştat cədvəlində/);
  assert.equal(checkSalary([unit], person("a", 0), 1000), "");
});

test("a night shift is split into day and night hours", () => {
  assert.deepEqual(shiftHours("09:00", "18:00"), { hours: 9, night: 0 });
  assert.deepEqual(shiftHours("21:00", "06:00"), { hours: 9, night: 8 });
});

test("a short rest, a long streak and an empty department are warned about", () => {
  const night = { start: "21:00", end: "06:00" };
  const day = { start: "09:00", end: "18:00" };
  const w = checkShifts({ assignments: new Map([["a", new Map([["2026-03-02", night], ["2026-03-03", day]])]]), away: new Map(), names: new Map([["a", "Ali"]]), minRestHours: 11, maxConsecutive: 6 });
  assert.equal(w.filter((x) => x.kind === "rest").length, 1);
  const days = patternDays("2026-03-01", "2026-03-10", 7, 0);
  const streak = checkShifts({ assignments: new Map([["a", new Map(days.map((d) => [d, day]))]]), away: new Map(), names: new Map(), minRestHours: 0, maxConsecutive: 6 });
  assert.equal(streak.filter((x) => x.kind === "streak").length, 1);
  const cover = checkCoverage({ days: ["2026-03-02"], staff: [{ id: "a", department: "Satış" }], assigned: new Map([["a", new Set(["2026-03-02"])]]), away: new Map([["a", new Map([["2026-03-02", "sick"]])]]), minByDepartment: new Map([["Satış", 1]]) });
  assert.equal(cover.length, 1);
});

test("a 2-on-2-off pattern lays shifts on half of the days", () => {
  assert.deepEqual(patternDays("2026-03-01", "2026-03-08", 2, 2), ["2026-03-01", "2026-03-02", "2026-03-05", "2026-03-06"]);
});

test("saved plan and shifts survive a damaged file", () => {
  const db = normalizeDb({ staffPlan: [{ department: "X", position: "Y", planned: "z", rate: 7 }, null], shifts: { templates: [], days: { a: { "2026-03-01": "day", bad: "x" } }, minRestHours: "q" } });
  assert.equal(db.staffPlan.length, 2);
  assert.equal(db.staffPlan[0].rate, 1);
  assert.equal(db.shifts.minRestHours, 11);
  assert.ok(db.shifts.templates.length >= 1);
  assert.deepEqual(Object.keys(db.shifts.days.a), ["2026-03-01"]);
});
