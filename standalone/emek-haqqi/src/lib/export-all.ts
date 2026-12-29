// The whole data as one workbook: a sheet for every part of the program.
import { attendanceCode } from "./calendar-az.ts";
import { employeePay } from "./payroll.ts";
import { kindOf } from "./hr-effects.ts";
import { employedIn, payForMonth } from "./payroll-month.ts";
import { RATE_LABEL } from "./staff-plan.ts";
import { shiftHours } from "./shifts.ts";
import { STATUS_TEXT } from "./leave-schedule.ts";
import type { Db } from "./model.ts";
import type { XlsxSheet } from "./xlsx.ts";

export function allSheets(db: Db): XlsxSheet[] {
  const name = new Map(db.employees.map((e) => [e.id, e.name]));
  const pay = (e: Db["employees"][number]) => (e.salary > 0 ? employeePay(e.salary, e.salaryType, e.sector, e.taxReduction) : null);
  const sheets: XlsxSheet[] = [];
  sheets.push({ name: "İşçilər", headers: ["Ad soyad", "FİN", "Vəzifə", "Departament", "Şöbə", "İşə qəbul", "Son iş günü", "Vəziyyət", "Maaş", "Növ", "Gross", "Net", "Sektor", "Vergi güzəşti", "İş həftəsi", "IBAN", "Doğum tarixi", "Telefon", "Ünvan", "Vəsiqə", "Sınaq sonu", "Müqavilə sonu", "Məzuniyyət (gün/il)", "İstifadə olunub"],
    rows: db.employees.map((e) => [e.name, e.fin, e.position, e.department, e.section, e.startDate, e.endDate, e.status === "left" ? "çıxıb" : "işləyir", e.salary, e.salaryType, pay(e)?.gross ?? 0, pay(e)?.net ?? 0, e.sector === "public" ? "dövlət/neft-qaz" : "özəl", e.taxReduction, e.weekHours, e.iban, e.birthDate, e.phone, e.address, `${e.idSeries} ${e.idNumber}`.trim(), e.probationEnd, e.contractEnd, e.vacationDays, e.vacationUsed]) });
  sheets.push({ name: "Struktur", headers: ["Departament", "Şöbə"], rows: db.structure.departments.flatMap((d) => (d.sections.length ? d.sections.map((s) => [d.name, s]) : [[d.name, ""]])) });
  sheets.push({ name: "Vəzifələr", headers: ["Vəzifə"], rows: db.structure.positions.map((p) => [p]) });
  sheets.push({ name: "Ştat", headers: ["Departament", "Şöbə", "Vəzifə", "Səviyyə", "Ştat sayı", "Dərəcə", "Maaş min", "Maaş max", "Açılış", "Bağlanma"], rows: db.staffPlan.map((u) => [u.department, u.section, u.position, u.level || "", u.planned, RATE_LABEL[u.rate] || String(u.rate), u.salaryMin, u.salaryMax, u.startMonth || "", u.endMonth || ""]) });
  sheets.push({ name: "Əmrlər", headers: ["№", "Tarix", "İşçi", "Növ", "Başlama", "Bitmə", "Əsas", "Tətbiq"], rows: db.orders.map((o) => [o.number, o.date, o.employeeName, kindOf(o.kind)?.label || o.kind, o.values.from || "", o.values.to || "", o.values.basis || "", o.applied ? "bəli" : "xeyr"]) });
  sheets.push({ name: "Məzuniyyət qrafiki", headers: ["İşçi", "Başlama", "Bitmə", "Gün", "Vəziyyət"], rows: db.leavePlan.map((x) => [name.get(x.employeeId) || "", x.start, x.end, x.days, STATUS_TEXT[x.status] || x.status]) });
  const att: (string | number)[][] = [];
  for (const [month, m] of Object.entries(db.months).sort()) for (const [id, marks] of Object.entries(m.marks)) for (const [date, code] of Object.entries(marks).sort()) att.push([name.get(id) || "", month, date, attendanceCode(code)?.label || code]);
  sheets.push({ name: "Davamiyyət", headers: ["İşçi", "Ay", "Tarix", "Qeyd"], rows: att });
  const tpl = new Map(db.shifts.templates.map((t) => [t.id, t]));
  const sh: (string | number)[][] = [];
  for (const [id, days] of Object.entries(db.shifts.days)) for (const [date, t] of Object.entries(days).sort()) { const x = tpl.get(t); if (x) sh.push([name.get(id) || "", date, x.name, x.start, x.end, shiftHours(x.start, x.end).hours]); }
  sheets.push({ name: "Növbələr", headers: ["İşçi", "Tarix", "Növbə", "Başlama", "Bitmə", "Saat"], rows: sh });
  const payRows: (string | number)[][] = [];
  for (const month of Object.keys(db.months).sort()) for (const e of db.employees) {
    if (!employedIn(e, month) || !(e.salary > 0)) continue;
    const r = payForMonth(e, month, db.months[month]).result;
    payRows.push([month, e.name, r.gross, r.incomeTax, r.employeeSocial + r.employeeUnemployment + r.employeeMedical, r.net, r.advances, r.toPay, r.employerCost, r.benefitAmount]);
  }
  sheets.push({ name: "Maaş (işlənmiş aylar)", headers: ["Ay", "İşçi", "Hesablanıb (gross)", "Gəlir vergisi", "İşçi sığortası", "Net", "Avans", "Ödənilir", "İşəgötürənin xərci", "Müavinət"], rows: payRows });
  sheets.push({ name: "Şirkət təqvimi", headers: ["Tarix", "Növ", "Ad"], rows: db.calendar.map((c) => [c.day, c.kind === "off" ? "qeyri-iş" : c.kind === "work" ? "iş günü" : "qısaldılmış", c.label]) });
  return sheets;
}
