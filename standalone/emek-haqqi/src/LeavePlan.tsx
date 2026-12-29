import { useMemo, useState } from "react";
import { monthlyLoad, planLeave, scheduleWarnings, STATUS_TEXT, type ScheduleEntry } from "./lib/leave-schedule";
import { vacationBalance } from "./lib/payroll";
import type { Db } from "./lib/model";
import { Field, Modal, dmy, downloadXlsx } from "./ui";

const MONTHS = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"];

export function LeavePlan({ db, update }: { db: Db; update: (fn: (d: Db) => Db) => void }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [adding, setAdding] = useState(false);
  const [empId, setEmpId] = useState("");
  const [start, setStart] = useState("");
  const [days, setDays] = useState(14);
  const today = new Date().toISOString().slice(0, 10);
  const people = db.employees.filter((e) => e.status === "active").map((e) => ({ id: e.id, name: e.name, department: e.department }));
  const entries = db.leavePlan.filter((x) => x.start.startsWith(`${year}`) || x.end.startsWith(`${year}`));
  const nameOf = (id: string) => db.employees.find((e) => e.id === id)?.name || "—";
  const load = useMemo(() => monthlyLoad(db.leavePlan, people, year), [db.leavePlan, db.employees, year]); // eslint-disable-line react-hooks/exhaustive-deps
  const emp = db.employees.find((e) => e.id === empId);
  const plan = start && days > 0 ? planLeave(start, days) : null;
  const balance = emp ? vacationBalance({ start: emp.startDate, end: emp.endDate, entitlement: emp.vacationDays, used: emp.vacationUsed + db.leavePlan.filter((x) => x.employeeId === emp.id && x.status === "approved" && !x.start.startsWith(`${year}`)).reduce((s, x) => s + x.days, 0) }, today) : { remaining: 0 };
  const warnings = emp && plan ? scheduleWarnings({ employeeId: emp.id, start: plan.start, end: plan.end, days: plan.days }, db.leavePlan, people, balance) : [];
  const setStatus = (id: string, status: string) => update((d) => ({ ...d, leavePlan: d.leavePlan.map((x) => (x.id === id ? { ...x, status } : x)) }));
  const save = () => {
    if (!emp || !plan) return;
    const entry: ScheduleEntry = { id: crypto.randomUUID(), employeeId: emp.id, start: plan.start, end: plan.end, days: plan.days, status: "proposed" };
    update((d) => ({ ...d, leavePlan: [...d.leavePlan, entry] }));
    setAdding(false);
    setStart("");
  };
  return (
    <section className="panel">
      <div className="toolbar">
        <Field label="İl"><input type="number" min={2020} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value) || year)} /></Field>
        <span className="spacer" />
        <button type="button" className="secondary" disabled={!entries.length} onClick={() => downloadXlsx(`mezuniyyet-qrafiki-${year}.xlsx`, ["İşçi", "Departament", "Başlanğıc", "Bitmə", "Gün", "Vəziyyət"], [...entries].sort((a, b) => a.start.localeCompare(b.start)).map((x) => [nameOf(x.employeeId), db.employees.find((e) => e.id === x.employeeId)?.department || "", dmy(x.start), dmy(x.end), x.days, STATUS_TEXT[x.status] || x.status]), `Qrafik ${year}`)}>Excel</button>
        <button type="button" className="primary" disabled={!people.length} onClick={() => { setEmpId(people[0]?.id || ""); setAdding(true); }}>+ Məzuniyyət planla</button>
      </div>
      {!entries.length ? <p className="muted empty">{year}-ci il üçün planlaşdırılmış məzuniyyət yoxdur.</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table list">
            <thead><tr><th>İşçi</th><th>Departament</th><th>Başlanğıc</th><th>Bitmə</th><th>Gün</th><th>Vəziyyət</th><th /></tr></thead>
            <tbody>
              {[...entries].sort((a, b) => a.start.localeCompare(b.start)).map((x) => (
                <tr key={x.id}>
                  <td><b>{nameOf(x.employeeId)}</b></td><td>{db.employees.find((e) => e.id === x.employeeId)?.department || "—"}</td><td>{dmy(x.start)}</td><td>{dmy(x.end)}</td><td>{x.days}</td>
                  <td><select value={x.status} onChange={(e) => setStatus(x.id, e.target.value)}>{Object.entries(STATUS_TEXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></td>
                  <td className="actions"><button type="button" className="danger" onClick={() => update((d) => ({ ...d, leavePlan: d.leavePlan.filter((y) => y.id !== x.id) }))}>Sil</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {load.length > 0 && (
        <>
          <h4>Aylar üzrə yüklənmə (məzuniyyətdə olan işçi sayı)</h4>
          <div className="admin-table-wrap">
            <table className="admin-table list load">
              <thead><tr><th>Departament</th><th>İşçi</th>{MONTHS.map((m) => <th key={m} className="r">{m}</th>)}</tr></thead>
              <tbody>{load.map((r) => <tr key={r.department}><td>{r.department}</td><td>{r.size}</td>{r.months.map((n, i) => <td key={i} className={`r${n > Math.max(1, Math.floor(r.size * 0.34)) && r.size > 1 ? " hot" : ""}`}>{n || ""}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </>
      )}
      {adding && (
        <Modal title="Məzuniyyət planla" onClose={() => setAdding(false)}>
          <div className="form-grid">
            <Field label="İşçi"><select value={empId} onChange={(e) => setEmpId(e.target.value)}>{db.employees.filter((e) => e.status === "active").map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
            <Field label="Başlanğıc"><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="İş günü sayı"><input type="number" min={1} max={90} value={days} onChange={(e) => setDays(Number(e.target.value))} /></Field>
          </div>
          {plan && <p className="muted fine-print">{dmy(plan.start)} – {dmy(plan.end)}, işə çıxış {dmy(plan.returnDate)} ({plan.calendarDays} təqvim günü). Qalan məzuniyyət: {balance.remaining} gün.</p>}
          {warnings.map((w) => <p className="warn" key={w}>{w}</p>)}
          <div className="modal-actions"><button type="button" className="ghost" onClick={() => setAdding(false)}>Ləğv et</button><button type="button" className="primary" disabled={!plan} onClick={save}>Əlavə et</button></div>
        </Modal>
      )}
    </section>
  );
}
