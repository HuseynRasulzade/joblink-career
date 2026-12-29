// What a signed order does to the data: the personnel card changes and the leave days get marked in the attendance.
import { monthDays } from "./calendar-az.ts";
import { ORDER_KINDS, orderNumber, type OrderKind } from "./orders.ts";
import { planLeave } from "./leave-schedule.ts";
import { emptyMonth, type Db, type Employee, type SavedOrder } from "./model.ts";

const KINDS_BY_ID = new Map(ORDER_KINDS.map((k) => [k.id, k]));
export const kindOf = (id: OrderKind) => KINDS_BY_ID.get(id);

export const nextOrderNumber = (orders: SavedOrder[], kind: OrderKind, date: string, employeeId: string) => {
  const year = date.slice(0, 4);
  const count = orders.filter((o) => o.date.startsWith(year)).length + 1;
  // The sequence number comes first so that numbers of one year never repeat.
  return `${count}/${orderNumber(kind, date, employeeId).split("-").slice(1).join("-").replace(/-[0-9A-F]{4}$/, "")}-${year}`;
};

const eachDay = (from: string, to: string) => {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`) && out.length < 400; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};

// Marks the days of a range with an attendance code. Rest days and holidays are skipped (they need no mark).
export function markLeave(db: Db, employeeId: string, from: string, to: string, code: string): { db: Db; marked: number } {
  const months = { ...db.months };
  let marked = 0;
  const byMonth = new Map<string, string[]>();
  for (const d of eachDay(from, to)) byMonth.set(d.slice(0, 7), [...(byMonth.get(d.slice(0, 7)) || []), d]);
  for (const [month, dates] of byMonth) {
    const days = monthDays(Number(month.slice(0, 4)), Number(month.slice(5, 7)));
    const data = { ...emptyMonth(), ...months[month] };
    const marks = { ...(data.marks[employeeId] || {}) };
    for (const date of dates) {
      const day = days.find((x) => x.date === date);
      if (!day || day.off) continue;
      marks[date] = code;
      marked += 1;
    }
    months[month] = { ...data, marks: { ...data.marks, [employeeId]: marks } };
  }
  return { db: { ...db, months }, marked };
}

export type Applied = { db: Db; note: string } | { error: string };

// The end date of a main leave counted in working days from its start (holidays inside are not counted).
export const vacationEnd = (start: string, days: number) => planLeave(start, days);

export function applyOrder(db: Db, order: SavedOrder): Applied {
  const e = db.employees.find((x) => x.id === order.employeeId);
  if (!e) return { error: "İşçi tapılmadı." };
  const v = order.values;
  const patch = (fields: Partial<Employee>, note: string): Applied => ({ db: { ...db, employees: db.employees.map((x) => (x.id === e.id ? { ...x, ...fields } : x)) }, note });
  const meta = kindOf(order.kind);
  switch (order.kind) {
    case "transfer": {
      const f: Partial<Employee> = {};
      if (v.newPosition) f.position = v.newPosition;
      if (v.newDepartment) f.department = v.newDepartment;
      if (v.newSection) f.section = v.newSection;
      if (Number(v.salary) > 0) {
        f.salary = Number(v.salary);
        f.salaryType = v.salaryType === "net" ? "net" : "gross";
      }
      return patch(f, "Vəzifə/bölmə (və maaş) kartda dəyişdirildi.");
    }
    case "salary":
      if (!(Number(v.salary) > 0)) return { error: "Yeni maaş yazılmayıb." };
      return patch({ salary: Number(v.salary), salaryType: v.salaryType === "net" ? "net" : "gross" }, "Maaş kartda dəyişdirildi.");
    case "name":
      return v.newName ? patch({ name: v.newName }, "Ad kartda dəyişdirildi.") : { error: "Yeni ad yazılmayıb." };
    case "termination":
    case "reduction":
      if (!v.from) return { error: "Xitam tarixi yazılmayıb." };
      return patch({ status: "left", endDate: v.from }, `İşçi ${v.from} tarixindən «işdən çıxıb» kimi qeyd olundu.`);
    case "extend":
      return v.to ? patch({ contractEnd: v.to }, "Müqavilənin bitmə tarixi dəyişdirildi.") : { error: "Yeni bitmə tarixi yazılmayıb." };
    case "probation":
      return patch({ probationEnd: "" }, "Sınaq müddəti bağlandı.");
    case "recall":
    case "compensation":
    case "bonus":
    case "discipline":
    case "hire":
    case "postpone":
    case "restday":
    case "overtime":
    case "training":
    case "substitute":
    case "schedule":
    case "suspension":
      if (order.kind !== "suspension") return { db, note: "Əmr reyestrdə saxlanıldı (kartda dəyişiklik tələb olunmur; əlavə ödəniş varsa «Aylıq maaş → Əlavələr»də daxil edin)." };
    // falls through: a suspension is marked in the attendance like a leave
    default: {
      const code = order.kind === "suspension" ? "suspension" : meta?.leaveCode;
      if (!code || !v.from || !v.to) return { db, note: "Əmr reyestrdə saxlanıldı." };
      const { db: next, marked } = markLeave(db, e.id, v.from, v.to, code);
      let employees = next.employees;
      if (order.kind === "vacation" || order.kind === "extendleave") {
        employees = employees.map((x) => (x.id === e.id ? { ...x, vacationUsed: x.vacationUsed + marked } : x));
      }
      return { db: { ...next, employees }, note: `${marked} iş günü davamiyyətdə qeyd olundu${order.kind === "vacation" || order.kind === "extendleave" ? "; istifadə olunmuş məzuniyyət artırıldı" : ""}.` };
    }
  }
}

type Snapshot = { employee: Employee; marks: Record<string, Record<string, string> | null>; shiftless?: never };

// What the order is about to touch, so that it can be taken back.
export function snapshotFor(db: Db, order: SavedOrder): string {
  const e = db.employees.find((x) => x.id === order.employeeId);
  if (!e) return "";
  const marks: Snapshot["marks"] = {};
  const from = order.values.from;
  const to = order.values.to || order.values.from;
  if (from && to) for (const d of eachDay(from, to)) marks[d.slice(0, 7)] = db.months[d.slice(0, 7)]?.marks[e.id] ? { ...db.months[d.slice(0, 7)].marks[e.id] } : null;
  return JSON.stringify({ employee: e, marks } satisfies Snapshot);
}

export function undoOrder(db: Db, order: SavedOrder): Db | null {
  if (!order.undo) return null;
  let snap: Snapshot;
  try {
    snap = JSON.parse(order.undo) as Snapshot;
  } catch {
    return null;
  }
  const months = { ...db.months };
  for (const [month, marks] of Object.entries(snap.marks)) {
    const data = { ...emptyMonth(), ...months[month] };
    const all = { ...data.marks };
    if (marks) all[snap.employee.id] = marks;
    else delete all[snap.employee.id];
    months[month] = { ...data, marks: all };
  }
  return { ...db, employees: db.employees.map((x) => (x.id === snap.employee.id ? snap.employee : x)), months };
}
