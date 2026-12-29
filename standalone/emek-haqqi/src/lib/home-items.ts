import { vacationBalance, employeePay } from "./payroll.ts";
import { summarize, bandConflicts, unitActive, type PlanPerson } from "./staff-plan.ts";
import type { Db } from "./model.ts";

const dmy = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso || "") ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "—");
export const planPeople = (db: Db): PlanPerson[] =>
  db.employees.map((e) => ({ id: e.id, name: e.name, department: e.department, section: e.section, position: e.position, status: e.status, gross: e.salary > 0 ? employeePay(e.salary, e.salaryType, e.sector, e.taxReduction).gross : 0 }));

export type Item = { tone: "bad" | "warn" | "info"; text: string; go?: string; days?: number };
const daysTo = (iso: string, today: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

// What needs attention today: dates that are coming, missing data and open items.
export function homeItems(db: Db, today: string): Item[] {
  const out: Item[] = [];
  const active = db.employees.filter((e) => e.status === "active");
  for (const e of active) {
    if (e.probationEnd) {
      const n = daysTo(e.probationEnd, today);
      if (n >= 0 && n <= 30) out.push({ tone: "warn", days: n, go: "orders", text: `${e.name}: sınaq müddəti ${dmy(e.probationEnd)} tarixində bitir (${n} gün qalıb). «Sınaq müddətinin yekunları» əmri hazırlayın.` });
      else if (n < 0 && n >= -60) out.push({ tone: "bad", days: n, go: "orders", text: `${e.name}: sınaq müddəti ${dmy(e.probationEnd)} tarixində bitib, yekun əmri yoxdur.` });
    }
    if (e.contractEnd) {
      const n = daysTo(e.contractEnd, today);
      if (n >= 0 && n <= 45) out.push({ tone: "warn", days: n, go: "orders", text: `${e.name}: müddətli müqavilə ${dmy(e.contractEnd)} tarixində bitir (${n} gün). Uzatma və ya xitam əmri lazımdır.` });
      else if (n < 0) out.push({ tone: "bad", days: n, go: "orders", text: `${e.name}: müddətli müqavilənin müddəti ${dmy(e.contractEnd)} tarixində bitib.` });
    }
    if (e.birthDate) {
      const md = e.birthDate.slice(5);
      const next = `${today.slice(0, 4)}-${md}` >= today ? `${today.slice(0, 4)}-${md}` : `${Number(today.slice(0, 4)) + 1}-${md}`;
      const n = daysTo(next, today);
      if (n <= 7) out.push({ tone: "info", days: n, text: `${e.name}: ad günü ${n === 0 ? "bu gün" : `${n} gündən sonra`} (${dmy(next)}).` });
    }
    const bal = vacationBalance({ start: e.startDate, end: e.endDate, entitlement: e.vacationDays, used: e.vacationUsed }, today);
    if (bal.remaining > e.vacationDays * 1.5) out.push({ tone: "warn", go: "leave", text: `${e.name}: istifadə olunmamış ${bal.remaining} gün məzuniyyət yığılıb. Qrafikə əlavə edin.` });
    if (bal.remaining < 0) out.push({ tone: "warn", text: `${e.name}: məzuniyyət balansı mənfidir (${bal.remaining} gün, qabaqcadan götürülüb).` });
    const gaps = [!e.fin && "FİN", !e.iban && "IBAN", !(e.salary > 0) && "maaş", !e.position && "vəzifə"].filter(Boolean);
    if (gaps.length) out.push({ tone: "info", go: "employees", text: `${e.name}: kartda çatışmayan məlumat — ${gaps.join(", ")}.` });
  }
  const waiting = db.orders.filter((o) => !o.applied);
  if (waiting.length) out.push({ tone: "warn", go: "orders", text: `${waiting.length} əmr reyestrdə var, amma işçi kartına və davamiyyətə tətbiq olunmayıb.` });
  const month = today.slice(0, 7);
  const units = db.staffPlan.filter((u) => unitActive(u, month));
  if (units.length) {
    const sum = summarize(units, planPeople(db));
    if (sum.unplaced.length) out.push({ tone: "warn", go: "plan", text: `${sum.unplaced.length} işçinin ştat cədvəlində yeri yoxdur.` });
    const over = sum.rows.filter((r) => r.free < 0);
    if (over.length) out.push({ tone: "bad", go: "plan", text: `Ştatdan artıq işçi var: ${over.map((r) => `${r.position} (${r.department}, +${-r.free})`).join(", ")}.` });
    const c = bandConflicts(units, planPeople(db));
    if (c.length) out.push({ tone: "warn", go: "plan", text: `${c.length} işçinin maaşı ştat vilkəsindən kənardadır.` });
  }
  const noSign = !db.company.name || !db.company.director;
  if (noSign) out.push({ tone: "info", go: "settings", text: "Şirkətin adı və direktor «Ayarlar»da yazılmayıb: əmrlər və sənədlər boş qalacaq." });
  const rank = { bad: 0, warn: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.tone] - rank[b.tone] || (a.days ?? 999) - (b.days ?? 999));
}

