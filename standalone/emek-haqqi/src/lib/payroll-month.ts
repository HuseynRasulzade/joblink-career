// One employee's pay for one month, from the employee card, the production calendar, the attendance marks and the month's inputs.
// The same rules as the payroll of the platform this was taken from: lib/payroll-calc.ts (pay), lib/hr-calc.ts (leave and benefits).
import { monthDays, type CalendarDay } from "./calendar-az.ts";
import { EMPTY_INPUTS, computePay, dayStatus, isInsuredCode, isVacationCode, vacationCalendarDays, type DayStatus, type PayResult } from "./payroll-calc.ts";
import { employeePay } from "./payroll.ts";
import { averageMonthlyForLeave, BENEFIT_MIN_INSURANCE_MONTHS, MATERNITY_BENEFIT_PERCENT, SICK_BENEFIT_PERCENT, unusedLeaveCompensation } from "./hr-calc.ts";
import { emptyMonth, type Db, type Employee, type MonthData } from "./model.ts";

export type MonthPay = {
  employee: Employee;
  gross: number; // the contract gross salary
  result: PayResult;
  advances: number;
  paid: boolean;
  estimatedAverage: boolean; // leave or benefit is paid from an average that was not given: the current gross is used
  average: number;
  vacationCalendarDays: number;
  averageMonths: number; // how many earlier months the average was taken from (0 = typed in by hand or unknown)
};

const addMonths = (month: string, n: number) => {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
// The average monthly pay of the up to 12 months before `month`, from the months the person was employed (Labor Code 140).
// A month nobody opened counts as worked in full. The pay of past months is figured with today's card (a past raise is not tracked).
export function historyAverage(db: Db, e: Employee, month: string): { average: number; months: number } | null {
  const earnings: number[] = [];
  for (let i = 12; i >= 1; i--) {
    const m = addMonths(month, -i);
    if (!employedIn(e, m) || (e.startDate && `${m}-01` < e.startDate.slice(0, 7) + "-01")) continue;
    earnings.push(payForMonth(e, m, db.months[m]).result.gross);
  }
  if (!earnings.length) return null;
  return { average: averageMonthlyForLeave(earnings).averageMonthly, months: earnings.length };
}

export const monthRange = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { year: y, month: m, first: `${month}-01`, last: `${month}-${String(last).padStart(2, "0")}` };
};
// Was the person employed at any day of the month?
export const employedIn = (e: Employee, month: string) => {
  const r = monthRange(month);
  if (!e.startDate || e.startDate > r.last) return false;
  if (e.status === "left" && e.endDate && e.endDate < r.first) return false;
  return true;
};

export function payForMonth(e: Employee, month: string, data: MonthData = emptyMonth(), auto?: { average: number; months: number } | null): MonthPay {
  const r = monthRange(month);
  const days: CalendarDay[] = monthDays(r.year, r.month);
  const working = days.filter((d) => d.off === "");
  const marks = data.marks[e.id] || {};
  const left = e.status === "left" && !!e.endDate;
  const statuses: DayStatus[] = working.map((d) => ((e.startDate && d.date < e.startDate) || (left && d.date > e.endDate) ? "outside" : dayStatus(marks[d.date] || "")));
  const gross = e.salary > 0 ? employeePay(e.salary, e.salaryType, e.sector, e.taxReduction).gross : 0;
  const vacationOf = (date: string) => isVacationCode(marks[date] || "");
  const insuredOf = (date: string) => isInsuredCode(marks[date] || "");
  const vacation = vacationCalendarDays(days, vacationOf);
  const insuredDays = vacationCalendarDays(days, insuredOf, true);
  const leaving = left && e.endDate.startsWith(month);
  const given = Number(data.average[e.id]) || 0;
  const average = given > 0 ? given : auto && auto.average > 0 ? auto.average : gross;
  let annual: { mask: boolean[]; calendarDays: number; averageMonthly: number } | undefined;
  let insured: { averageMonthly: number; calendarDays: number; percent: number; eligible?: boolean | null; cap?: number | null } | undefined;
  let leaveCompensation: { days: number; averageMonthly: number } | undefined;
  if (vacation.workingDays > 0) annual = { mask: working.map((d) => vacationOf(d.date)), calendarDays: vacation.calendarDays, averageMonthly: average };
  if (insuredDays.workingDays > 0) {
    const maternity = Object.values(marks).includes("maternity");
    let eligible: boolean | null = null;
    if (e.startDate) {
      const from = new Date(`${e.startDate}T00:00:00Z`);
      const to = new Date(`${month}-01T00:00:00Z`);
      const here = Math.max(0, (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth() - (to.getUTCDate() < from.getUTCDate() ? 1 : 0));
      eligible = here + Math.max(0, e.insuranceBefore) >= BENEFIT_MIN_INSURANCE_MONTHS;
    }
    insured = { averageMonthly: average, calendarDays: insuredDays.calendarDays, percent: maternity ? MATERNITY_BENEFIT_PERCENT : SICK_BENEFIT_PERCENT, eligible, cap: null };
  }
  if (leaving) {
    const unused = unusedLeaveCompensation({ hireDate: e.startDate || e.endDate, endDate: e.endDate, mainLeaveDays: e.vacationDays, usedDays: e.vacationUsed, monthlyEarnings: [average || gross] });
    if (unused && unused.unusedDays > 0) leaveCompensation = { days: unused.unusedDays, averageMonthly: average };
  }
  const given_inputs = data.inputs[e.id] || {};
  const advances = Math.max(0, Number(data.advances[e.id]) || 0);
  const result = computePay({
    taxDay: `${month}-01`,
    monthlySalary: gross,
    statuses,
    weekHours: e.weekHours,
    sector: e.sector,
    taxReduction: e.taxReduction,
    inputs: { ...EMPTY_INPUTS, ...given_inputs, nightPercent: Number(given_inputs.nightPercent) || e.nightPercent || 0 },
    annual,
    insured,
    leaveCompensation,
    advances,
  });
  return { employee: e, gross, result, advances, paid: !!data.paid[e.id], estimatedAverage: (!!annual || !!insured || !!leaveCompensation) && !(given > 0) && !(auto && auto.months >= 12), average, vacationCalendarDays: vacation.calendarDays, averageMonths: given > 0 ? 0 : auto?.months || 0 };
}

export type MonthTotals = { gross: number; incomeTax: number; employeeInsurance: number; net: number; deductions: number; advances: number; toPay: number; employerContributions: number; employerCost: number; benefits: number };
export function totalsOf(rows: MonthPay[]): MonthTotals {
  const t: MonthTotals = { gross: 0, incomeTax: 0, employeeInsurance: 0, net: 0, deductions: 0, advances: 0, toPay: 0, employerContributions: 0, employerCost: 0, benefits: 0 };
  for (const { result: x } of rows) {
    t.gross += x.gross;
    t.incomeTax += x.incomeTax;
    t.employeeInsurance += x.employeeSocial + x.employeeUnemployment + x.employeeMedical;
    t.net += x.net;
    t.deductions += x.otherDeductions.reduce((s, d) => s + d.applied, 0);
    t.advances += x.advances;
    t.toPay += x.toPay;
    t.employerContributions += x.employerSocial + x.employerUnemployment + x.employerMedical;
    t.employerCost += x.employerCost;
    t.benefits += x.benefitAmount;
  }
  for (const k of Object.keys(t) as (keyof MonthTotals)[]) t[k] = Math.round(t[k] * 100) / 100;
  return t;
}
