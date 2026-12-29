// The data of the program: company, employees and, for every month, the attendance marks and the one-off pay inputs.
import type { Sector } from "./salary.ts";
import type { SalaryType } from "./payroll.ts";
import type { PayInputs } from "./payroll-calc.ts";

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
};

export type MonthData = {
  marks: Record<string, Record<string, string>>; // employeeId → date → attendance code
  inputs: Record<string, Partial<PayInputs>>;
  advances: Record<string, number>;
  average: Record<string, number>; // the average monthly pay of the previous 12 months, when the user knows it (otherwise the current gross is used)
  paid: Record<string, boolean>;
};

export type Db = {
  version: 1;
  company: { name: string; voen: string; address: string; payDay: number };
  employees: Employee[];
  months: Record<string, MonthData>;
};

export const emptyMonth = (): MonthData => ({ marks: {}, inputs: {}, advances: {}, average: {}, paid: {} });
export const emptyDb = (): Db => ({ version: 1, company: { name: "", voen: "", address: "", payDay: 15 }, employees: [], months: {} });
export const newEmployee = (): Employee => ({
  id: crypto.randomUUID(), name: "", fin: "", position: "", department: "", startDate: new Date().toISOString().slice(0, 10), endDate: "", status: "active",
  salary: 0, salaryType: "gross", sector: "private", taxReduction: 0, weekHours: 40, iban: "", nightPercent: 0, vacationDays: 21, vacationUsed: 0, insuranceBefore: 0, note: "",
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
  return { version: 1, company: { name: str(company.name), voen: str(company.voen), address: str(company.address), payDay: Math.min(31, Math.max(1, num(company.payDay, 15))) }, employees, months };
}
