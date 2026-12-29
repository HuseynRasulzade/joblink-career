import { useMemo, useState } from "react";
import { LEVELS, RATES, RATE_LABEL, bandConflicts, summarize, unitActive, type PlanPerson, type PlanUnit } from "./lib/staff-plan";
import { employeePay } from "./lib/payroll";
import type { Db } from "./lib/model";
import { Field, Modal, azn, downloadXlsx, num2 } from "./ui";

export const planPeople = (db: Db): PlanPerson[] =>
  db.employees.map((e) => ({ id: e.id, name: e.name, department: e.department, section: e.section, position: e.position, status: e.status, gross: e.salary > 0 ? employeePay(e.salary, e.salaryType, e.sector, e.taxReduction).gross : 0 }));

const blank = (): PlanUnit => ({ id: crypto.randomUUID(), department: "", section: "", position: "", planned: 1, rate: 1, salaryMin: 0, salaryMax: 0, level: "", startMonth: "", endMonth: "" });

function UnitForm({ db, initial, onSave, onClose }: { db: Db; initial: PlanUnit; onSave: (u: PlanUnit) => void; onClose: () => void }) {
  const [u, setU] = useState(initial);
  const set = <K extends keyof PlanUnit>(k: K, v: PlanUnit[K]) => setU((x) => ({ ...x, [k]: v }));
  const problem = !u.department.trim() ? "Departamenti yazın." : !u.position.trim() ? "Vəzifəni yazın." : !(u.planned >= 1) ? "Ştat sayı ən azı 1 olmalıdır." : u.salaryMax && u.salaryMax < u.salaryMin ? "Maksimum maaş minimumdan az ola bilməz." : u.startMonth && u.endMonth && u.endMonth < u.startMonth ? "Bağlanma ayı açılışdan əvvəl ola bilməz." : "";
  const sections = db.structure.departments.find((d) => d.name === u.department)?.sections || [];
  return (
    <Modal title={initial.position ? "Ştat vahidinə düzəliş" : "Yeni ştat vahidi"} onClose={onClose}>
      <div className="form-grid two">
        <Field label="Departament"><input list="sp-dep" value={u.department} onChange={(e) => set("department", e.target.value)} autoFocus /></Field>
        <Field label="Şöbə (boş ola bilər)"><input list="sp-sec" value={u.section} onChange={(e) => set("section", e.target.value)} /></Field>
        <Field label="Vəzifə"><input list="sp-pos" value={u.position} onChange={(e) => set("position", e.target.value)} /></Field>
        <Field label="Səviyyə">
          <select value={u.level || ""} onChange={(e) => set("level", e.target.value)}><option value="">—</option>{LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}</select>
        </Field>
        <Field label="Ştat sayı"><input type="number" min={1} value={u.planned} onChange={(e) => set("planned", Math.round(Number(e.target.value)))} /></Field>
        <Field label="Ştat dərəcəsi">
          <select value={u.rate} onChange={(e) => set("rate", Number(e.target.value))}>{RATES.map((r) => <option key={r} value={r}>{RATE_LABEL[r]}</option>)}</select>
        </Field>
        <Field label="Maaş: minimum (gross, AZN)"><input type="number" min={0} step="0.01" value={u.salaryMin} onChange={(e) => set("salaryMin", Number(e.target.value))} /></Field>
        <Field label="Maaş: maksimum (0 = minimumla eyni)"><input type="number" min={0} step="0.01" value={u.salaryMax} onChange={(e) => set("salaryMax", Number(e.target.value))} /></Field>
        <Field label="Açılış ayı (boş = əvvəldən)"><input type="month" value={u.startMonth || ""} onChange={(e) => set("startMonth", e.target.value)} /></Field>
        <Field label="Bağlanma ayı (boş = müddətsiz)"><input type="month" value={u.endMonth || ""} onChange={(e) => set("endMonth", e.target.value)} /></Field>
      </div>
      <datalist id="sp-dep">{db.structure.departments.map((d) => <option key={d.name} value={d.name} />)}</datalist>
      <datalist id="sp-sec">{sections.map((n) => <option key={n} value={n} />)}</datalist>
      <datalist id="sp-pos">{db.structure.positions.map((n) => <option key={n} value={n} />)}</datalist>
      {problem && <p className="warn">{problem}</p>}
      <div className="modal-actions"><button type="button" className="ghost" onClick={onClose}>Ləğv et</button><button type="button" className="primary" disabled={!!problem} onClick={() => onSave({ ...u, department: u.department.trim(), section: u.section.trim(), position: u.position.trim() })}>Yadda saxla</button></div>
    </Modal>
  );
}

export function StaffPlan({ db, update }: { db: Db; update: (fn: (d: Db) => Db) => void }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [editing, setEditing] = useState<PlanUnit | null>(null);
  const people = useMemo(() => planPeople(db), [db.employees]); // eslint-disable-line react-hooks/exhaustive-deps
  const units = db.staffPlan.filter((u) => unitActive(u, month));
  const sum = useMemo(() => summarize(units, people), [units, people]);
  const conflicts = useMemo(() => bandConflicts(units, people), [units, people]);
  const save = (u: PlanUnit) => { update((d) => ({ ...d, staffPlan: d.staffPlan.some((x) => x.id === u.id) ? d.staffPlan.map((x) => (x.id === u.id ? u : x)) : [...d.staffPlan, u] })); setEditing(null); };
  const exportXlsx = () => downloadXlsx(`ştat-cədvəli-${month}.xlsx`, ["Departament", "Şöbə", "Vəzifə", "Səviyyə", "Ştat sayı", "Dərəcə", "Dolu", "Boş", "Maaş min", "Maaş max", "Aylıq büdcə (gross)"],
    [...sum.rows.map((r) => [r.department, r.section, r.position, r.level || "", r.planned, RATE_LABEL[r.rate], r.filled, r.free, r.salaryMin, Math.max(r.salaryMin, r.salaryMax), r.budget]), ["CƏMİ", "", "", "", sum.total.planned, "", sum.total.filled, sum.total.planned - sum.total.filled, "", "", sum.total.budget]], "Ştat");
  return (
    <section className="panel">
      <div className="toolbar">
        <Field label="Ay (plan bu aya görə göstərilir)"><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
        <span className="spacer" />
        <button type="button" className="secondary" disabled={!sum.rows.length} onClick={exportXlsx}>Excel</button>
        <button type="button" className="primary" onClick={() => setEditing(blank())}>+ Ştat vahidi</button>
      </div>
      {!db.staffPlan.length ? <p className="muted empty">Ştat cədvəli boşdur. Hər vəzifə üçün neçə ştat və maaş vilkəsi olduğunu əlavə edin; proqram işçiləri avtomatik yerləşdirib boş yerləri göstərəcək.</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table list">
            <thead><tr><th>Departament / şöbə</th><th>Vəzifə</th><th className="r">Plan</th><th className="r">Dolu</th><th className="r">Boş</th><th className="r">Maaş vilkəsi</th><th className="r">Büdcə</th><th /></tr></thead>
            <tbody>
              {sum.rows.map((r) => {
                const orig = db.staffPlan.find((x) => x.id === r.id)!;
                return (
                  <tr key={r.id}>
                    <td>{r.department}{r.section && <small className="muted"> / {r.section}</small>}</td>
                    <td><b>{r.position}</b>{r.level && <small className="muted"> · {r.level}</small>}{r.rate < 1 && <small className="tag">{RATE_LABEL[r.rate]}</small>}{(r.startMonth || r.endMonth) && <small className="muted"> · {r.startMonth || "…"} – {r.endMonth || "…"}</small>}</td>
                    <td className="r">{r.planned}</td>
                    <td className="r">{r.filled}</td>
                    <td className={`r ${r.free < 0 ? "over" : r.free > 0 ? "free" : ""}`}>{r.free < 0 ? `+${-r.free} artıq` : r.free}</td>
                    <td className="r">{r.salaryMin || r.salaryMax ? `${num2(r.salaryMin)}${r.salaryMax > r.salaryMin ? ` – ${num2(r.salaryMax)}` : ""}` : "—"}</td>
                    <td className="r">{r.budget ? num2(r.budget) : "—"}</td>
                    <td className="actions"><button type="button" onClick={() => setEditing(orig)}>Düzəliş</button><button type="button" className="danger" onClick={() => window.confirm("Bu ştat vahidi silinsin?") && update((d) => ({ ...d, staffPlan: d.staffPlan.filter((x) => x.id !== r.id) }))}>Sil</button></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr className="calc-strong"><td colSpan={2}>CƏMİ</td><td className="r">{sum.total.planned}</td><td className="r">{sum.total.filled}</td><td className="r">{sum.total.planned - sum.total.filled}</td><td /><td className="r">{num2(sum.total.budget)}</td><td /></tr></tfoot>
          </table>
        </div>
      )}
      {sum.departments.length > 1 && (
        <>
          <h4>Departamentlər üzrə</h4>
          <div className="admin-table-wrap"><table className="admin-table list"><thead><tr><th>Departament</th><th className="r">Plan</th><th className="r">Dolu</th><th className="r">Boş</th><th className="r">Tam ştat ekvivalenti</th><th className="r">Büdcə</th></tr></thead>
            <tbody>{sum.departments.map((d) => <tr key={d.department}><td>{d.department || "—"}</td><td className="r">{d.planned}</td><td className="r">{d.filled}</td><td className="r">{d.free}</td><td className="r">{d.fte}</td><td className="r">{d.budget ? num2(d.budget) : "—"}</td></tr>)}</tbody></table></div>
        </>
      )}
      {sum.unplaced.length > 0 && <p className="warn">Ştat cədvəlində yeri olmayan işçilər ({sum.unplaced.length}): {sum.unplaced.map((p) => `${p.name} (${p.position || "vəzifəsiz"})`).join(", ")}. Onlar üçün ştat vahidi əlavə edin.</p>}
      {conflicts.map((c) => <p className="warn" key={c.person.id + c.unit.id}>{c.person.name}: maaşı {azn(c.person.gross || 0)}, «{c.unit.position}» üçün vilkə {num2(c.band[0])}–{num2(c.band[1])} AZN ({c.side === "below" ? "vilkədən aşağı" : "vilkədən yuxarı"}).</p>)}
      <p className="muted fine-print">İşçilər vəzifəsinə, departamentinə və şöbəsinə görə ən yaxın ştat vahidinə avtomatik yerləşdirilir. Maaş vilkəsi gross məbləğə görə yoxlanır.</p>
      {editing && <UnitForm key={editing.id} db={db} initial={editing} onSave={save} onClose={() => setEditing(null)} />}
    </section>
  );
}
