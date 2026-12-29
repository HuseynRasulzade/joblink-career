import { useMemo, useState } from "react";
import { monthDays, summarize } from "./lib/calendar-az";
import { cleanInputs } from "./lib/payroll-calc";
import { checkCoverage, checkShifts, patternDays, type ShiftTimes } from "./lib/shift-rules";
import { shiftHours, validTime } from "./lib/shifts";
import { emptyMonth, type Db, type Employee } from "./lib/model";
import { employedIn, monthRange } from "./lib/payroll-month";
import { Field, downloadXlsx } from "./ui";

export function Shifts({ db, update, month, setMonth }: { db: Db; update: (fn: (d: Db) => Db) => void; month: string; setMonth: (m: string) => void }) {
  const sh = db.shifts;
  const r = monthRange(month);
  const days = useMemo(() => monthDays(r.year, r.month), [r.year, r.month, db.calendar]);
  const people = db.employees.filter((e) => employedIn(e, month) && e.status === "active").sort((a, b) => a.name.localeCompare(b.name, "az"));
  const tpl = new Map(sh.templates.map((t) => [t.id, t]));
  const [brush, setBrush] = useState(sh.templates[0]?.id || "");
  const [pat, setPat] = useState({ emp: "", work: 2, rest: 2, offset: 0 });
  const data = db.months[month] || emptyMonth();
  const patch = (fn: (s: Db["shifts"]) => Db["shifts"]) => update((d) => ({ ...d, shifts: fn(d.shifts) }));
  const setCells = (empId: string, dates: string[], value: string) =>
    patch((s) => {
      const mine = { ...(s.days[empId] || {}) };
      for (const d of dates) (value ? (mine[d] = value) : delete mine[d]);
      return { ...s, days: { ...s.days, [empId]: mine } };
    });
  const click = (e: Employee, date: string) => {
    const cur = sh.days[e.id]?.[date] || "";
    setCells(e.id, [date], cur === brush ? "" : brush);
  };
  const dates = days.map((d) => d.date);
  const away = new Map<string, Map<string, string>>(people.map((p) => [p.id, new Map(Object.entries(data.marks[p.id] || {}).filter(([, c]) => c && c !== "work" && c !== "remote" && c !== "training" && c !== "trip"))]));
  const assignments = new Map<string, Map<string, ShiftTimes>>();
  for (const p of people) {
    const m = new Map<string, ShiftTimes>();
    for (const [d, id] of Object.entries(sh.days[p.id] || {})) if (d.startsWith(month) && tpl.get(id)) m.set(d, tpl.get(id)!);
    if (m.size) assignments.set(p.id, m);
  }
  const warnings = [
    ...checkShifts({ assignments, away, names: new Map(people.map((p) => [p.id, p.name])), minRestHours: sh.minRestHours, maxConsecutive: sh.maxConsecutive }),
    ...checkCoverage({ days: dates, staff: people.map((p) => ({ id: p.id, department: p.department })), assigned: new Map([...assignments].map(([id, m]) => [id, new Set(m.keys())])), away, minByDepartment: new Map(Object.entries(sh.minByDepartment)) }),
  ];
  const totals = (e: Employee) => {
    let hours = 0, night = 0, count = 0;
    for (const [d, id] of Object.entries(sh.days[e.id] || {})) {
      const t = tpl.get(id);
      if (!d.startsWith(month) || !t) continue;
      const h = shiftHours(t.start, t.end);
      hours += h.hours; night += h.night; count += 1;
    }
    return { hours: Math.round(hours * 100) / 100, night: Math.round(night * 100) / 100, count };
  };
  const applyPattern = () => {
    const e = people.find((p) => p.id === pat.emp) || people[0];
    if (!e || !brush) return;
    setCells(e.id, patternDays(dates[0], dates[dates.length - 1], pat.work, pat.rest, pat.offset), brush);
  };
  // Hours a person's shifts add up to against the month's norm: the part above it is overtime, shifts on rest days are rest-day work.
  const payFigures = (e: Employee) => {
    const off = new Set(days.filter((d) => d.off).map((d) => d.date));
    let workdayHours = 0, restHours = 0, night = 0;
    for (const [d, id] of Object.entries(sh.days[e.id] || {})) {
      const t = tpl.get(id);
      if (!d.startsWith(month) || !t) continue;
      const h = shiftHours(t.start, t.end);
      night += h.night;
      if (off.has(d)) restHours += h.hours; else workdayHours += h.hours;
    }
    const norm = summarize(days, {}, { start: e.startDate, end: e.status === "left" ? e.endDate : "" }, e.weekHours).hours;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    return { overtime: r1(Math.max(0, workdayHours - norm)), rest: r1(restHours), night: r1(night), norm };
  };
  const toPayroll = () => {
    const rows = people.filter((e) => totals(e).count > 0).map((e) => ({ e, ...payFigures(e) }));
    if (!rows.length) return window.alert("Bu ay üçün növbə qoyulmayıb.");
    const text = rows.map((r) => `${r.e.name}: artıq iş ${r.overtime} saat, istirahət/bayram günü ${r.rest} saat, gecə ${r.night} saat`).join("\n");
    if (!window.confirm(`${month} ayı üçün «Aylıq maaş → Əlavələr»ə yazılsın? (Əvvəlki artıq iş, istirahət günü və gecə saatları əvəz olunacaq; mükafat və tutulmalar toxunulmur.)\n\n${text}`)) return;
    update((d) => {
      const m = { ...emptyMonth(), ...d.months[month] };
      const inputs = { ...m.inputs };
      for (const r of rows) inputs[r.e.id] = cleanInputs({ ...(inputs[r.e.id] || {}), overtimeHours: r.overtime, restDayHours: r.rest, nightHours: r.night });
      return { ...d, months: { ...d.months, [month]: { ...m, inputs } } };
    });
  };
  const departments = [...new Set(people.map((p) => p.department).filter(Boolean))];
  const addTemplate = () => patch((s) => ({ ...s, templates: [...s.templates, { id: crypto.randomUUID(), name: "Yeni növbə", start: "08:00", end: "16:00" }] }));
  const setT = (id: string, f: Partial<{ name: string; start: string; end: string }>) => patch((s) => ({ ...s, templates: s.templates.map((t) => (t.id === id ? { ...t, ...f } : t)) }));
  const exportXlsx = () => downloadXlsx(`novbe-${month}.xlsx`, ["İşçi", "Departament", ...days.map((d) => String(Number(d.date.slice(8)))), "Növbə", "Saat", "Gecə saatı"],
    people.map((e) => [e.name, e.department, ...dates.map((d) => tpl.get(sh.days[e.id]?.[d] || "")?.name || ""), totals(e).count, totals(e).hours, totals(e).night]), `Növbə ${month}`);
  return (
    <section className="panel">
      <div className="toolbar">
        <Field label="Ay"><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
        <Field label="Fırça (xanaya basanda qoyulan növbə)">
          <select value={brush} onChange={(e) => setBrush(e.target.value)}>{sh.templates.map((t) => <option key={t.id} value={t.id}>{t.name} {t.start}–{t.end}</option>)}</select>
        </Field>
        <span className="spacer" />
        <button type="button" className="secondary" disabled={!people.length} onClick={toPayroll}>Maaşa köçür</button>
        <button type="button" className="secondary" disabled={!people.length} onClick={exportXlsx}>Excel</button>
      </div>
      <details className="shift-tools">
        <summary>Növbə növləri və qaydalar</summary>
        {sh.templates.map((t) => (
          <div className="ded" key={t.id}>
            <input value={t.name} onChange={(e) => setT(t.id, { name: e.target.value })} aria-label="Ad" />
            <input type="time" value={t.start} onChange={(e) => setT(t.id, { start: e.target.value })} />
            <input type="time" value={t.end} onChange={(e) => setT(t.id, { end: e.target.value })} />
            <button type="button" className="danger" disabled={sh.templates.length < 2} onClick={() => patch((s) => ({ ...s, templates: s.templates.filter((x) => x.id !== t.id), days: Object.fromEntries(Object.entries(s.days).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([, id]) => id !== t.id))])) }))}>Sil</button>
            {(!validTime(t.start) || !validTime(t.end)) && <small className="warn-text">vaxt səhvdir</small>}
            <small className="muted">{shiftHours(t.start, t.end).hours} saat{shiftHours(t.start, t.end).night ? `, o cümlədən gecə ${shiftHours(t.start, t.end).night}` : ""}</small>
          </div>
        ))}
        <button type="button" className="secondary" onClick={addTemplate}>+ Növbə növü</button>
        <div className="form-grid two">
          <Field label="Növbələr arası ən az fasilə (saat)"><input type="number" min={0} value={sh.minRestHours} onChange={(e) => patch((s) => ({ ...s, minRestHours: Number(e.target.value) }))} /></Field>
          <Field label="Ardıcıl ən çox iş günü"><input type="number" min={1} value={sh.maxConsecutive} onChange={(e) => patch((s) => ({ ...s, maxConsecutive: Math.max(1, Number(e.target.value)) }))} /></Field>
          {departments.map((d) => <Field key={d} label={`${d}: hər gün növbədə ən az (nəfər)`}><input type="number" min={0} value={sh.minByDepartment[d] || 0} onChange={(e) => patch((s) => ({ ...s, minByDepartment: { ...s.minByDepartment, [d]: Number(e.target.value) } }))} /></Field>)}
        </div>
      </details>
      {!people.length ? <p className="muted empty">Bu ay işləyən işçi yoxdur.</p> : (
        <>
          <div className="toolbar pattern">
            <Field label="Təkrarlanan qrafik: işçi"><select value={pat.emp || people[0].id} onChange={(e) => setPat({ ...pat, emp: e.target.value })}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="İş günü"><input type="number" min={1} value={pat.work} onChange={(e) => setPat({ ...pat, work: Number(e.target.value) })} /></Field>
            <Field label="İstirahət"><input type="number" min={0} value={pat.rest} onChange={(e) => setPat({ ...pat, rest: Number(e.target.value) })} /></Field>
            <Field label="Başlanğıc sürüşməsi"><input type="number" min={0} value={pat.offset} onChange={(e) => setPat({ ...pat, offset: Number(e.target.value) })} /></Field>
            <button type="button" className="secondary" onClick={applyPattern}>Aya tətbiq et</button>
            <button type="button" className="ghost" onClick={() => { const e = people.find((p) => p.id === pat.emp) || people[0]; setCells(e.id, dates, ""); }}>Ayı təmizlə</button>
          </div>
          <div className="admin-table-wrap">
            <table className="timesheet shift-grid">
              <thead><tr><th className="who">İşçi</th>{days.map((d) => <th key={d.date} className={d.off ? "off" : ""} title={d.label}>{Number(d.date.slice(8))}</th>)}<th>Gün</th><th>Saat</th><th>Gecə</th></tr></thead>
              <tbody>
                {people.map((e) => {
                  const t = totals(e);
                  return (
                    <tr key={e.id}>
                      <td className="who">{e.name}</td>
                      {days.map((d) => {
                        const id = sh.days[e.id]?.[d.date] || "";
                        const tt = tpl.get(id);
                        const gone = away.get(e.id)?.has(d.date);
                        return <td key={d.date} className={`${d.off ? "off " : ""}${tt ? "mk " : ""}${gone ? "gone" : ""}`} title={gone ? "İşçi bu gün yoxdur" : tt ? `${tt.name} ${tt.start}–${tt.end}` : ""}><button type="button" className="cell" onClick={() => click(e, d.date)}>{tt ? tt.name.slice(0, 2) : gone ? "×" : ""}</button></td>;
                      })}
                      <td>{t.count}</td><td>{t.hours}</td><td>{t.night}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {warnings.length > 0 && <div className="warn"><b>{warnings.length} xəbərdarlıq:</b><ul>{warnings.slice(0, 40).map((w, i) => <li key={i}>{w.text}</li>)}</ul>{warnings.length > 40 && <small>… və daha {warnings.length - 40}</small>}</div>}
      <p className="muted fine-print">Fırçanı seçib xanalara basın (təkrar basanda silinir). × — işçinin həmin gün məzuniyyət/xəstəlik qeydi var. Gecə saatları 22:00–06:00 (Əmək M. 94). «Maaşa köçür»: növbələrin cəmi aylıq norma saatını keçirsə, artığı artıq iş, istirahət/bayram gününə düşən növbələr istirahət günü işi, 22:00–06:00 hissəsi gecə işi kimi «Aylıq maaş → Əlavələr»ə yazılır (nahar fasiləsi çıxılmır).</p>
    </section>
  );
}
