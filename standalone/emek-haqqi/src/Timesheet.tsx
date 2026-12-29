import { useMemo, useState } from "react";
import { attendanceCode, monthDays, summarize } from "./lib/calendar-az";
import { emptyMonth, type Db, type Employee } from "./lib/model";
import { employedIn, monthRange } from "./lib/payroll-month";
import { monthLabel } from "./lib/payslip-html";
import { AttendanceModal } from "./Payroll";
import { Field, downloadXlsx, printHtml } from "./ui";

export function Timesheet({ db, update, month, setMonth }: { db: Db; update: (fn: (d: Db) => Db) => void; month: string; setMonth: (m: string) => void }) {
  const [edit, setEdit] = useState<Employee | null>(null);
  const r = monthRange(month);
  const days = useMemo(() => monthDays(r.year, r.month), [r.year, r.month, db.calendar]);
  const data = db.months[month] || emptyMonth();
  const rows = db.employees.filter((e) => employedIn(e, month)).sort((a, b) => a.name.localeCompare(b.name, "az")).map((e) => ({ e, s: summarize(days, data.marks[e.id] || {}, { start: e.startDate, end: e.status === "left" ? e.endDate : "" }, e.weekHours) }));
  const cell = (e: Employee, date: string, off: boolean) => {
    if ((e.startDate && date < e.startDate) || (e.status === "left" && e.endDate && date > e.endDate)) return "";
    const code = (data.marks[e.id] || {})[date];
    return code ? attendanceCode(code)?.short || "?" : off ? "" : "İ";
  };
  const exportXlsx = () =>
    downloadXlsx(`tabel-${month}.xlsx`, ["İşçi", "Vəzifə", ...days.map((d) => String(Number(d.date.slice(8)))), "Norma", "İşlənib", "Saat"],
      rows.map(({ e, s }) => [e.name, e.position, ...days.map((d) => cell(e, d.date, !!d.off)), s.norm, s.worked, s.hours]), `Tabel ${month}`);
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const printTable = () =>
    printHtml(`<!doctype html><html lang="az"><head><meta charset="utf-8"><title>Tabel ${month}</title><style>@page{size:A4 landscape;margin:10mm}body{font:11px Arial,sans-serif}h1{font-size:15px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:2px 3px;text-align:center}td.n{text-align:left;white-space:nowrap}.off{background:#ddd}.sign{margin-top:28px;display:flex;justify-content:space-between}</style></head><body>
<h1>İş vaxtının uçotu tabeli — ${esc(monthLabel(month))}</h1><p>${esc(db.company.name || "")}${db.company.voen ? ` · VÖEN ${esc(db.company.voen)}` : ""}</p>
<table><tr><th>№</th><th>Ad, soyad</th><th>Vəzifə</th>${days.map((d) => `<th class="${d.off ? "off" : ""}">${Number(d.date.slice(8))}</th>`).join("")}<th>Norma</th><th>İşlənib</th><th>Saat</th></tr>
${rows.map(({ e, s }, i) => `<tr><td>${i + 1}</td><td class="n">${esc(e.name)}</td><td class="n">${esc(e.position)}</td>${days.map((d) => `<td class="${d.off ? "off" : ""}">${esc(cell(e, d.date, !!d.off))}</td>`).join("")}<td>${s.norm}</td><td>${s.worked}</td><td>${s.hours}</td></tr>`).join("")}</table>
<div class="sign"><span>Tabeli tərtib etdi: ____________</span><span>${esc(db.company.directorTitle)}: ${esc(db.company.director)} ____________</span></div></body></html>`);
  return (
    <section className="panel">
      <div className="toolbar">
        <Field label="Ay"><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
        <span className="muted">{monthLabel(month)}</span><span className="spacer" />
        <button type="button" className="secondary" disabled={!rows.length} onClick={exportXlsx}>Excel</button>
        <button type="button" className="secondary" disabled={!rows.length} onClick={printTable}>Çap et</button>
      </div>
      {!rows.length ? <p className="muted empty">Bu ay üçün işçi yoxdur.</p> : (
        <div className="admin-table-wrap">
          <table className="timesheet">
            <thead>
              <tr><th className="who">İşçi</th>{days.map((d) => <th key={d.date} className={d.off ? "off" : ""} title={d.label}>{Number(d.date.slice(8))}</th>)}<th>Norma</th><th>İşlənib</th><th>Saat</th></tr>
            </thead>
            <tbody>
              {rows.map(({ e, s }) => (
                <tr key={e.id}>
                  <td className="who"><button type="button" className="linkish" onClick={() => setEdit(e)} title="Davamiyyəti düzəlt">{e.name}</button></td>
                  {days.map((d) => { const t = cell(e, d.date, !!d.off); return <td key={d.date} className={`${d.off ? "off " : ""}${t && t !== "İ" ? "mk" : ""}`}>{t}</td>; })}
                  <td>{s.norm}</td><td>{s.worked}</td><td>{s.hours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted fine-print">İ — işdə; boz xanalar istirahət və bayram günləridir. Qeydləri dəyişmək üçün işçinin adına basın (və ya «Əmrlər»dən məzuniyyət əmri tətbiq edin). Kodlar: {["annual", "sick", "unpaid", "trip", "absent", "maternity"].map((c) => `${attendanceCode(c)?.short} — ${attendanceCode(c)?.label}`).join("; ")} və s.</p>
      {edit && <AttendanceModal employee={edit} month={month} data={data} onClose={() => setEdit(null)} onSave={(marks) => { update((d) => ({ ...d, months: { ...d.months, [month]: { ...emptyMonth(), ...d.months[month], marks: { ...(d.months[month]?.marks || {}), [edit.id]: marks } } } })); setEdit(null); }} />}
    </section>
  );
}
