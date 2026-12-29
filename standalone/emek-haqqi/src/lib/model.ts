// The data of the program: company, employees and, for every month, the attendance marks and the one-off pay inputs.
import type { Sector } from "./salary.ts";
import type { SalaryType } from "./payroll.ts";
import type { PayInputs } from "./payroll-calc.ts";
import type { ScheduleEntry } from "./leave-schedule.ts";
import type { OrderKind } from "./orders.ts";
import type { PlanUnit } from "./staff-plan.ts";
import type { CalendarOverride } from "./calendar-az.ts";

export type Employee = {
  id: string;
  name: string;
  fin: string;
  position: string;
  department: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // last working day; empty while working
  status: "active" | "left";
  salary: number; // the amount in `salaryType`
  salaryType: SalaryType;
  sector: Sector;
  taxReduction: number; // monthly income reduction for the tax relief (0, 50, 100, 200 ...)
  weekHours: number; // 40, 36 or 24
  iban: string;
  nightPercent: number; // night-work supplement of the contract
  vacationDays: number; // main leave days per year (21 or 30)
  vacationUsed: number; // main leave days already taken
  insuranceBefore: number; // months of insurance record before this job (sickness benefit needs 6 months in all)
  note: string;
  // Personnel card
  section: string;
  birthDate: string;
  phone: string;
  address: string;
  idSeries: string; // identity card series and number
  idNumber: string;
  idIssuedBy: string;
  probationEnd: string;
  contractEnd: string; // empty: indefinite contract
};

export type SavedOrder = {
  id: string;
  number: string;
  kind: OrderKind;
  date: string;
  employeeId: string;
  employeeName: string;
  values: Record<string, string>; // what the form held (from, to, salary, basis ...)
  text: string;
  applied: boolean; // the order's effect (card change, leave marks) was carried out
  appliedNote: string;
  undo: string; // JSON snapshot taken before the order was applied (empty when nothing was changed)
};

export type ShiftTemplate = { id: string; name: string; start: string; end: string };
export type Shifts = {
  templates: ShiftTemplate[];
  days: Record<string, Record<string, string>>; // employeeId → date → template id
  minRestHours: number;
  maxConsecutive: number;
  minByDepartment: Record<string, number>;
};
export const emptyShifts = (): Shifts => ({ templates: [{ id: "day", name: "Gündüz", start: "09:00", end: "18:00" }, { id: "night", name: "Gecə", start: "21:00", end: "06:00" }], days: {}, minRestHours: 11, maxConsecutive: 6, minByDepartment: {} });

export type Structure = { departments: { name: string; sections: string[] }[]; positions: string[] };

export type MonthData = {
  marks: Record<string, Record<string, string>>; // employeeId → date → attendance code
  inputs: Record<string, Partial<PayInputs>>;
  advances: Record<string, number>;
  average: Record<string, number>; // the average monthly pay of the previous 12 months, when the user knows it (otherwise the current gross is used)
  paid: Record<string, boolean>;
};

export type Db = {
  version: 1;
  company: { name: string; voen: string; address: string; payDay: number; director: string; directorTitle: string; city: string };
  employees: Employee[];
  structure: Structure;
  orders: SavedOrder[];
  leavePlan: ScheduleEntry[];
  staffPlan: PlanUnit[];
  shifts: Shifts;
  calendar: CalendarOverride[]; // the company's own days off / working days
  months: Record<string, MonthData>;
};

export const emptyMonth = (): MonthData => ({ marks: {}, inputs: {}, advances: {}, average: {}, paid: {} });
export const emptyDb = (): Db => ({ version: 1, company: { name: "", voen: "", address: "", payDay: 15, director: "", directorTitle: "Direktor", city: "Bakı" }, employees: [], structure: { departments: [], positions: [] }, orders: [], leavePlan: [], staffPlan: [], shifts: emptyShifts(), calendar: [], months: {} });
export const newEmployee = (): Employee => ({
  id: crypto.randomUUID(), name: "", fin: "", position: "", department: "", startDate: new Date().toISOString().slice(0, 10), endDate: "", status: "active",
  salary: 0, salaryType: "gross", sector: "private", taxReduction: 0, weekHours: 40, iban: "", nightPercent: 0, vacationDays: 21, vacationUsed: 0, insuranceBefore: 0, note: "",
  section: "", birthDate: "", phone: "", address: "", idSeries: "", idNumber: "", idIssuedBy: "", probationEnd: "", contractEnd: "",
});

// A saved file may be old or hand-edited: bring every field to a valid value.
export function normalizeDb(raw: unknown): Db {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const base = emptyDb();
  const company = (o.company && typeof o.company === "object" ? o.company : {}) as Record<string, unknown>;
  const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const str = (v: unknown) => String(v ?? "");
  const employees = (Array.isArray(o.employees) ? o.employees : []).map((e): Employee => {
    const x = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    const d = newEmployee();
    return {
      id: str(x.id) || d.id, name: str(x.name), fin: str(x.fin), position: str(x.position), department: str(x.department),
      startDate: str(x.startDate), endDate: str(x.endDate), status: x.status === "left" ? "left" : "active",
      salary: Math.max(0, num(x.salary)), salaryType: x.salaryType === "net" ? "net" : "gross", sector: x.sector === "public" ? "public" : "private",
      taxReduction: Math.max(0, num(x.taxReduction)), weekHours: [24, 36, 40].includes(num(x.weekHours)) ? num(x.weekHours) : 40, iban: str(x.iban),
      nightPercent: Math.max(0, num(x.nightPercent)), vacationDays: Math.max(0, num(x.vacationDays, 21)), vacationUsed: Math.max(0, num(x.vacationUsed)),
      insuranceBefore: Math.max(0, num(x.insuranceBefore)), note: str(x.note),
      section: str(x.section), birthDate: str(x.birthDate), phone: str(x.phone), address: str(x.address), idSeries: str(x.idSeries), idNumber: str(x.idNumber), idIssuedBy: str(x.idIssuedBy), probationEnd: str(x.probationEnd), contractEnd: str(x.contractEnd),
    };
  });
  const months: Record<string, MonthData> = {};
  const rawMonths = (o.months && typeof o.months === "object" ? o.months : {}) as Record<string, Record<string, unknown>>;
  for (const [key, value] of Object.entries(rawMonths)) {
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    const m = emptyMonth();
    const v = (value || {}) as Partial<MonthData>;
    Object.assign(m, { marks: v.marks || {}, inputs: v.inputs || {}, advances: v.advances || {}, average: v.average || {}, paid: v.paid || {} });
    months[key] = m;
  }
  const st = (o.structure && typeof o.structure === "object" ? o.structure : {}) as Record<string, unknown>;
  const structure: Structure = {
    departments: (Array.isArray(st.departments) ? st.departments : []).map((d) => {
      const x = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
      return { name: str(x.name), sections: (Array.isArray(x.sections) ? x.sections : []).map(str).filter(Boolean) };
    }).filter((d) => d.name),
    positions: (Array.isArray(st.positions) ? st.positions : []).map(str).filter(Boolean),
  };
  const orders = (Array.isArray(o.orders) ? o.orders : []).map((r): SavedOrder => {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const values = (x.values && typeof x.values === "object" ? x.values : {}) as Record<string, unknown>;
    return { id: str(x.id) || crypto.randomUUID(), number: str(x.number), kind: str(x.kind) as OrderKind, date: str(x.date), employeeId: str(x.employeeId), employeeName: str(x.employeeName), values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, str(v)])), text: str(x.text), applied: !!x.applied, appliedNote: str(x.appliedNote), undo: str(x.undo) };
  });
  const leavePlan = (Array.isArray(o.leavePlan) ? o.leavePlan : []).map((r): ScheduleEntry => {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    return { id: str(x.id) || crypto.randomUUID(), employeeId: str(x.employeeId), start: str(x.start), end: str(x.end), days: num(x.days), status: str(x.status) || "proposed" };
  });
  return {
    version: 1,
    company: { name: str(company.name), voen: str(company.voen), address: str(company.address), payDay: Math.min(31, Math.max(1, num(company.payDay, 15))), director: str(company.director), directorTitle: str(company.directorTitle) || "Direktor", city: str(company.city) || "Bakı" },
    employees, structure, orders, leavePlan, months,
    staffPlan: normalizePlan(o.staffPlan),
    shifts: normalizeShifts(o.shifts),
    calendar: (Array.isArray(o.calendar) ? o.calendar : []).map((r): CalendarOverride => {
      const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
      return { day: text(x.day), kind: x.kind === "work" ? "work" : x.kind === "short" ? "short" : "off", label: text(x.label) };
    }).filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.day)),
  };
}

const text = (v: unknown) => String(v ?? "");
const nonNeg = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
function normalizePlan(raw: unknown): PlanUnit[] {
  return (Array.isArray(raw) ? raw : []).map((r): PlanUnit => {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    return {
      id: text(x.id) || crypto.randomUUID(), department: text(x.department), section: text(x.section), position: text(x.position),
      planned: Math.max(0, Math.round(nonNeg(x.planned, 1))), rate: [1, 0.75, 0.5, 0.25].includes(Number(x.rate)) ? Number(x.rate) : 1,
      salaryMin: nonNeg(x.salaryMin), salaryMax: nonNeg(x.salaryMax), level: text(x.level), startMonth: text(x.startMonth), endMonth: text(x.endMonth),
    };
  });
}
function normalizeShifts(raw: unknown): Shifts {
  const base = emptyShifts();
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o) return base;
  const templates = (Array.isArray(o.templates) ? o.templates : []).map((t) => {
    const x = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
    return { id: text(x.id) || crypto.randomUUID(), name: text(x.name), start: text(x.start), end: text(x.end) };
  }).filter((t) => t.name);
  const days: Shifts["days"] = {};
  for (const [id, v] of Object.entries((o.days && typeof o.days === "object" ? o.days : {}) as Record<string, unknown>)) {
    if (v && typeof v === "object") days[id] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([d, t]) => [d, text(t)]).filter(([d, t]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && t));
  }
  const min = (o.minByDepartment && typeof o.minByDepartment === "object" ? o.minByDepartment : {}) as Record<string, unknown>;
  return { templates: templates.length ? templates : base.templates, days, minRestHours: nonNeg(o.minRestHours, 11), maxConsecutive: Math.max(1, Math.round(nonNeg(o.maxConsecutive, 6))), minByDepartment: Object.fromEntries(Object.entries(min).map(([k, v]) => [k, nonNeg(v)])) };
}
