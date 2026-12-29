import { useState } from "react";
import { yearCalendar } from "./lib/calendar-az";
import type { Db } from "./lib/model";
import { Field, dmy, downloadXlsx, printHtml } from "./ui";

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "İyun", "İyul", "Avqust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
const KIND = { off: "Qeyri-iş günü", work: "İş günü", short: "Qısaldılmış iş günü" } as const;

export function CalendarPage({ db, update }: { db: Db; update: (fn: (d: Db) => Db) => void }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [open, setOpen] = useState<number | null>(null);
  const [day, setDay] = useState("");
  const [kind, setKind] = useState<keyof typeof KIND>("off");
  const [label, setLabel] = useState("");
  const rows = yearCalendar(year, db.calendar);
  const sum = (k: "calendarDays" | "workDays" | "restDays" | "holidayDays" | "hours" | "paidHours") => rows.reduce((s, r) => s + r[k], 0);
  const mine = db.calendar.filter((c) => c.day.startsWith(`${year}-`));
  const add = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    update((d) => ({ ...d, calendar: [...d.calendar.filter((c) => c.day !== day), { day, kind, label: label.trim() }].sort((a, b) => a.day.localeCompare(b.day)) }));
    setDay(""); setLabel("");
  };
  const exportXlsx = () => downloadXlsx(`istehsalat-teqvimi-${year}.xlsx`, ["Ay", "Təqvim günü", "İş günü", "İstirahət günü", "Bayram günü", "Qısaldılmış gün", "Norma saatı", "Ödənilən saat"],
    [...rows.map((r) => [MONTHS[r.month - 1], r.calendarDays, r.workDays, r.restDays, r.holidayDays, r.shortDays, r.hours, r.paidHours]), ["İL ÜZRƏ", sum("calendarDays"), sum("workDays"), sum("restDays"), sum("holidayDays"), rows.reduce((s, r) => s + r.shortDays, 0), sum("hours"), sum("paidHours")]], `Təqvim ${year}`);
  const print = () => printHtml(`<!doctype html><html lang="az"><head><meta charset="utf-8"><title>İstehsalat təqvimi ${year}</title><style>body{font:12px Arial,sans-serif}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 6px;text-align:center}td:first-child{text-align:left}h1{font-size:16px}</style></head><body><h1>${year}-ci il üçün istehsalat təqvimi (40 saatlıq iş həftəsi)</h1>
<table><tr><th>Ay</th><th>Təqvim günü</th><th>İş günü</th><th>İstirahət</th><th>Bayram</th><th>Qısaldılmış</th><th>Norma saatı</th></tr>${rows.map((r) => `<tr><td>${MONTHS[r.month - 1]}</td><td>${r.calendarDays}</td><td>${r.workDays}</td><td>${r.restDays}</td><td>${r.holidayDays}</td><td>${r.shortDays}</td><td>${r.hours}</td></tr>`).join("")}
<tr><th>İl üzrə</th><th>${sum("calendarDays")}</th><th>${sum("workDays")}</th><th>${sum("restDays")}</th><th>${sum("holidayDays")}</th><th>${rows.reduce((s, r) => s + r.shortDays, 0)}</th><th>${sum("hours")}</th></tr></table>
<h3>Bayram və qeyri-iş günləri</h3><ul>${rows.flatMap((r) => r.days.filter((d) => d.off && d.off !== "weekend").map((d) => `<li>${dmy(d.date)} — ${d.label}</li>`)).join("")}</ul>${mine.length ? `<h3>Şirkətin öz günləri</h3><ul>${mine.map((c) => `<li>${dmy(c.day)} — ${KIND[c.kind]}${c.label ? `: ${c.label}` : ""}</li>`).join("")}</ul>` : ""}</body></html>`);
  const month = open ? rows[open - 1] : null;
  return (
    <section className="panel">
      <div className="toolbar">
        <Field label="İl"><input type="number" min={2020} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value) || year)} /></Field>
        <span className="spacer" />
        <button type="button" className="secondary" onClick={exportXlsx}>Excel</button>
        <button type="button" className="secondary" onClick={print}>Çap et</button>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table list">
          <thead><tr><th>Ay</th><th className="r">Təqvim günü</th><th className="r">İş günü</th><th className="r">İstirahət</th><th className="r">Bayram</th><th className="r">Qısaldılmış</th><th className="r">Norma saatı</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.month} onClick={() => setOpen(open === r.month ? null : r.month)} className="clickable"><td><b>{MONTHS[r.month - 1]}</b></td><td className="r">{r.calendarDays}</td><td className="r">{r.workDays}</td><td className="r">{r.restDays}</td><td className="r">{r.holidayDays}</td><td className="r">{r.shortDays}</td><td className="r">{r.hours}</td></tr>)}
          </tbody>
          <tfoot><tr className="calc-strong"><td>İl üzrə</td><td className="r">{sum("calendarDays")}</td><td className="r">{sum("workDays")}</td><td className="r">{sum("restDays")}</td><td className="r">{sum("holidayDays")}</td><td className="r">{rows.reduce((s, r) => s + r.shortDays, 0)}</td><td className="r">{sum("hours")}</td></tr></tfoot>
        </table>
      </div>
      <p className="muted fine-print">Norma 40 saatlıq həftə üçündür; bayram ərəfəsində iş günü 1 saat qısadır, amma tam ödənilir. Ayın üstünə basanda gün-gün siyahı açılır.</p>
      {month && (
        <div className="struct-card">
          <b>{MONTHS[month.month - 1]} {year}</b>
          <div className="cal">
            {month.days.map((d) => (
              <div key={d.date} className={`cal-day${d.off ? " off" : ""}${d.short ? " marked" : ""}`} title={d.label}>
                <small>{["B", "B.e", "Ç.a", "Ç", "C.a", "C", "Ş"][d.weekday]}</small><b>{Number(d.date.slice(8))}</b><span>{d.off && d.off !== "weekend" ? "bayr." : d.short ? "qısa" : ""}</span>
              </div>
            ))}
          </div>
          <ul className="fine-print">{month.days.filter((d) => d.label).map((d) => <li key={d.date}>{dmy(d.date)} — {d.label}</li>)}</ul>
        </div>
      )}
      <h3>Şirkətin öz qeyri-iş və ya iş günləri</h3>
      <div className="toolbar">
        <Field label="Tarix"><input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        <Field label="Növ"><select value={kind} onChange={(e) => setKind(e.target.value as keyof typeof KIND)}>{Object.entries(KIND).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
        <Field label="Ad"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="məs. korporativ istirahət" /></Field>
        <button type="button" className="primary" disabled={!day} onClick={add}>Əlavə et</button>
      </div>
      {mine.length > 0 && <ul className="todo">{mine.map((c) => <li key={c.day} className="info"><span>{dmy(c.day)} — {KIND[c.kind]}{c.label ? `: ${c.label}` : ""}</span><button type="button" className="danger" onClick={() => update((d) => ({ ...d, calendar: d.calendar.filter((x) => x.day !== c.day) }))}>Sil</button></li>)}</ul>}
      <p className="muted fine-print">Şirkət günləri tabel, növbə, maaş və hesablama cədvəllərinə dərhal təsir edir. Bayramlar rəsmi təqvimdən gəlir (həmin il Nazirlər Kabinetinin qərarı ilə iş günü köçürülübsə, o da nəzərə alınıb).</p>
    </section>
  );
}
