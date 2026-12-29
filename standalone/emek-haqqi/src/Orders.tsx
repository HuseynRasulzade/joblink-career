import { useMemo, useState } from "react";
import { applyOrder, kindOf, nextOrderNumber, snapshotFor, undoOrder, vacationEnd } from "./lib/hr-effects";
import { ORDER_KINDS, UNPAID_REASONS, buildOrder, leaveDays, type OrderInput, type OrderKind } from "./lib/orders";
import type { Db, Employee, SavedOrder } from "./lib/model";
import { Field, Modal, dmy, downloadXlsx, printHtml } from "./ui";

const LABELS: Record<string, string> = {
  from: "Başlanğıc / qüvvəyə minmə tarixi", to: "Bitmə tarixi", vacationKind: "Məzuniyyətin növü", salary: "Yeni məbləğ (AZN)", newPosition: "Yeni vəzifə", newDepartment: "Yeni departament",
  newSection: "Yeni şöbə", newBranch: "Yeni filial", basis: "Əsas (ərizə, arayış, səbəb)", place: "Yer", penalty: "İntizam tənbehi", newName: "Yeni ad, soyad", result: "Nəticə", schedule: "Yeni iş rejimi", quantity: "Miqdar (gün və ya saat)",
};
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function orderInput(db: Db, e: Employee, kind: OrderKind, number: string, date: string, v: Record<string, string>): OrderInput {
  const n = (x: string) => (Number(x) > 0 ? Number(x) : undefined);
  let to = v.to;
  let days = n(v.days);
  if (kind === "vacation" && v.from && days) to = vacationEnd(v.from, days)?.end || to;
  return {
    kind, number, date, city: db.company.city, company: { name: db.company.name, voen: db.company.voen, director: db.company.director, directorTitle: db.company.directorTitle },
    employee: { name: e.name, position: e.position, department: e.department, section: e.section, startDate: e.startDate },
    salary: kind === "hire" ? e.salary : n(v.salary), salaryBefore: e.salary || undefined, salaryType: v.salaryType === "net" ? "net" : kind === "hire" ? e.salaryType : "gross",
    probationEnd: kind === "hire" ? e.probationEnd : undefined,
    from: kind === "hire" ? e.startDate : v.from, to, days: v.from && to ? leaveDays(v.from, to) : undefined,
    vacationKind: v.vacationKind, newPosition: v.newPosition, newDepartment: v.newDepartment, newSection: v.newSection, newBranch: v.newBranch, basis: v.basis, place: v.place,
    penalty: v.penalty, newName: v.newName, result: v.result, schedule: v.schedule, quantity: n(v.quantity),
  };
}

function printOrder(db: Db, o: SavedOrder) {
  const e = db.employees.find((x) => x.id === o.employeeId);
  if (!e) return;
  const built = buildOrder(orderInput(db, e, o.kind, o.number, o.date, o.values));
  const [head, ...rest] = built.paragraphs;
  printHtml(`<!doctype html><html lang="az"><head><meta charset="utf-8"><title>${esc(built.title)}</title><style>body{font-family:"Times New Roman",serif;font-size:13pt;line-height:1.55;max-width:760px;margin:40px auto;padding:0 24px}p{margin:8px 0;text-align:justify}.t{text-align:center;font-weight:bold}.sig{white-space:pre-line;margin-top:44px}.n{font-size:9pt;color:#666;margin-top:30px}</style></head><body>
<p class="t">${esc(head)}</p>${rest.map((p, i) => `<p${i === 1 ? ' class="t"' : ""}>${esc(p)}</p>`).join("")}<p class="sig">${esc(built.signature)}</p><p class="n">Bu mətn layihədir; hüquqi əsaslar Əmək Məcəlləsinə görə yoxlanmalıdır.</p></body></html>`);
}

export function NewOrder({ db, update, onClose, initial }: { db: Db; update: (fn: (d: Db) => Db) => void; onClose: () => void; initial?: { employeeId?: string; kind?: OrderKind } }) {
  const people = db.employees.filter((e) => e.status === "active").sort((a, b) => a.name.localeCompare(b.name, "az"));
  const [empId, setEmpId] = useState(initial?.employeeId || people[0]?.id || "");
  const [kind, setKind] = useState<OrderKind>(initial?.kind || "vacation");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [v, setV] = useState<Record<string, string>>({ salaryType: "gross" });
  const [number, setNumber] = useState("");
  const e = db.employees.find((x) => x.id === empId);
  const meta = kindOf(kind)!;
  const auto = e ? nextOrderNumber(db.orders, kind, date, e.id) : "";
  const num = number || auto;
  const set = (k: string, value: string) => setV((x) => ({ ...x, [k]: value }));
  const fields = meta.fields.filter((f) => !(kind === "vacation" && f === "to"));
  const text = useMemo(() => (e ? buildOrder(orderInput(db, e, kind, num, date, v)).paragraphs.join("\n") : ""), [db, e, kind, num, date, v]);
  const groups = [...new Set(ORDER_KINDS.map((k) => k.group))];
  const preview = kind === "vacation" && v.from && Number(v.days) > 0 ? vacationEnd(v.from, Number(v.days)) : null;
  const problem = !e ? "İşçi seçin." : meta.fields.includes("from") && !v.from && kind !== "hire" ? "Tarixi yazın." : kind === "vacation" && !(Number(v.days) > 0) ? "Gün sayını yazın." : meta.fields.includes("to") && kind !== "vacation" && !v.to && meta.leaveCode ? "Bitmə tarixini yazın." : v.from && v.to && v.to < v.from ? "Bitmə tarixi başlanğıcdan əvvəl ola bilməz." : "";
  const save = () => {
    if (!e || problem) return;
    const values = { ...v };
    if (kind === "vacation" && preview) values.to = preview.end;
    const saved: SavedOrder = { id: crypto.randomUUID(), number: num, kind, date, employeeId: e.id, employeeName: e.name, values, text, applied: false, appliedNote: "", undo: "" };
    update((d) => ({ ...d, orders: [saved, ...d.orders] }));
    onClose();
  };
  return (
    <Modal title="Yeni kadr əmri" onClose={onClose} wide>
      <div className="form-grid two">
        <Field label="İşçi">
          <select value={empId} onChange={(x) => setEmpId(x.target.value)}>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.position ? ` — ${p.position}` : ""}</option>)}
          </select>
        </Field>
        <Field label="Əmrin növü">
          <select value={kind} onChange={(x) => { setKind(x.target.value as OrderKind); setV({ salaryType: "gross" }); }}>
            {groups.map((g) => <optgroup key={g} label={g}>{ORDER_KINDS.filter((k) => k.group === g).map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</optgroup>)}
          </select>
        </Field>
        <Field label="Əmrin tarixi"><input type="date" value={date} onChange={(x) => setDate(x.target.value)} /></Field>
        <Field label="Əmr №"><input value={number} placeholder={auto} onChange={(x) => setNumber(x.target.value)} /></Field>
        {kind === "vacation" && <Field label="Gün sayı (iş günü; bayramlar sayılmır)"><input type="number" min={1} value={v.days || ""} onChange={(x) => set("days", x.target.value)} /></Field>}
        {fields.map((f) => (
          <Field key={f} label={f === "from" && kind === "termination" ? "Xitam tarixi (son iş günü)" : LABELS[f]}>
            {f === "from" || f === "to" ? <input type="date" value={v[f] || ""} onChange={(x) => set(f, x.target.value)} />
              : f === "vacationKind" && kind === "unpaid" ? <select value={v.vacationKind || ""} onChange={(x) => set("vacationKind", x.target.value)}><option value="">—</option>{UNPAID_REASONS.map((r) => <option key={r.id} value={r.label}>{r.label}</option>)}</select>
              : f === "salary" || f === "quantity" ? <input type="number" min={0} step="0.01" value={v[f] || ""} onChange={(x) => set(f, x.target.value)} />
              : <input list={f === "newPosition" ? "dl-pos" : f === "newDepartment" ? "dl-dep" : undefined} value={v[f] || ""} onChange={(x) => set(f, x.target.value)} />}
          </Field>
        ))}
        {fields.includes("salary") && (
          <Field label="Maaş növü">
            <select value={v.salaryType} onChange={(x) => set("salaryType", x.target.value)}><option value="gross">Gross</option><option value="net">Net</option></select>
          </Field>
        )}
      </div>
      <datalist id="dl-pos">{db.structure.positions.map((p) => <option key={p} value={p} />)}</datalist>
      <datalist id="dl-dep">{db.structure.departments.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      {preview && <p className="muted fine-print">Məzuniyyət {dmy(v.from)} – {dmy(preview.end)} ({preview.calendarDays} təqvim günü{preview.holidays.length ? `, bayram günləri sayılmadı: ${preview.holidays.length}` : ""}); işə çıxış {dmy(preview.returnDate)}.</p>}
      <h4>Əmrin mətni</h4>
      <pre className="order-preview">{text}</pre>
      {problem && <p className="warn">{problem}</p>}
      {!db.company.name && <p className="warn">Şirkətin adı və direktor «Ayarlar»da yazılmayıb: əmrdə boş qalacaq.</p>}
      <div className="modal-actions">
        <button type="button" className="ghost" onClick={onClose}>Ləğv et</button>
        <button type="button" className="primary" disabled={!!problem} onClick={save}>Reyestrə əlavə et</button>
      </div>
    </Modal>
  );
}

export function Orders({ db, update, draft, clearDraft }: { db: Db; update: (fn: (d: Db) => Db) => void; draft?: { employeeId: string; kind: OrderKind } | null; clearDraft?: () => void }) {
  const [creating, setCreating] = useState(!!draft);
  const [query, setQuery] = useState("");
  const [state, setState] = useState<"all" | "open" | "applied">("all");
  const list = useMemo(() => {
    const q = query.toLocaleLowerCase("az").trim();
    return db.orders.filter((o) => (state === "all" ? true : state === "open" ? !o.applied : o.applied)).filter((o) => !q || `${o.number} ${o.employeeName} ${kindOf(o.kind)?.label}`.toLocaleLowerCase("az").includes(q)).sort((a, b) => b.date.localeCompare(a.date));
  }, [db.orders, query, state]);
  const apply = (o: SavedOrder) => {
    const r = applyOrder(db, o);
    if ("error" in r) return window.alert(r.error);
    if (!window.confirm(`Əmr işçinin kartına tətbiq olunsun?\n\n${r.note}\n\n(«Geri götür» düyməsi ilə əmri ləğv edə bilərsiniz.)`)) return;
    update((d) => {
      const again = applyOrder(d, o);
      if ("error" in again) return d;
      const undo = snapshotFor(d, o);
      return { ...again.db, orders: again.db.orders.map((x) => (x.id === o.id ? { ...x, applied: true, appliedNote: again.note, undo } : x)) };
    });
  };
  const revert = (o: SavedOrder) => {
    if (!window.confirm(`Əmr ${o.number} geri götürülsün? İşçi kartı və davamiyyət əmrdən əvvəlki vəziyyətə qayıdacaq (bu əmrdən sonra kartda və ya həmin günlərdə etdiyiniz dəyişikliklər də itəcək).`)) return;
    update((d) => {
      const back = undoOrder(d, o);
      return back ? { ...back, orders: back.orders.map((x) => (x.id === o.id ? { ...x, applied: false, appliedNote: "", undo: "" } : x)) } : d;
    });
  };
  return (
    <section className="panel">
      <div className="toolbar">
        <input className="search" placeholder="Nömrə, işçi və ya növ axtar" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={state} onChange={(e) => setState(e.target.value as typeof state)} aria-label="Vəziyyət">
          <option value="all">Hamısı</option><option value="open">Tətbiq olunmayıb</option><option value="applied">Tətbiq olunub</option>
        </select>
        <span className="spacer" />
        <button type="button" className="secondary" disabled={!db.orders.length} onClick={() => downloadXlsx("emr-reyestri.xlsx", ["№", "Tarix", "İşçi", "Növ", "Əsas", "Tətbiq"], db.orders.map((o) => [o.number, dmy(o.date), o.employeeName, kindOf(o.kind)?.label || o.kind, o.values.basis || "", o.applied ? "bəli" : "xeyr"]), "Əmrlər")}>Reyestri Excel-ə çıxar</button>
        <button type="button" className="primary" disabled={!db.employees.some((e) => e.status === "active")} onClick={() => setCreating(true)}>+ Yeni əmr</button>
      </div>
      {!db.orders.length ? <p className="muted empty">Hələ əmr yoxdur. İşçi əlavə edin, sonra «Yeni əmr» ilə məzuniyyət, keçirmə, maaş dəyişikliyi, xitam və s. əmrləri hazırlayın.</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table list">
            <thead><tr><th>№</th><th>Tarix</th><th>İşçi</th><th>Əmrin növü</th><th>Vəziyyət</th><th /></tr></thead>
            <tbody>
              {list.map((o) => (
                <tr key={o.id}>
                  <td>{o.number}</td><td>{dmy(o.date)}</td><td><b>{o.employeeName}</b></td>
                  <td>{kindOf(o.kind)?.label.replace(/ haqqında əmr.*/, "") || o.kind}{o.values.from && <small className="muted"> · {dmy(o.values.from)}{o.values.to ? ` – ${dmy(o.values.to)}` : ""}</small>}</td>
                  <td>{o.applied ? <small className="tag" title={o.appliedNote}>tətbiq olunub</small> : <small className="tag warn-tag">gözləyir</small>}</td>
                  <td className="actions">
                    <button type="button" onClick={() => printOrder(db, o)}>Çap</button>
                    {!o.applied && <button type="button" onClick={() => apply(o)}>Tətbiq et</button>}
                    {o.applied && o.undo && <button type="button" onClick={() => revert(o)}>Geri götür</button>}
                    <button type="button" className="danger" onClick={() => window.confirm(`Əmr ${o.number} reyestrdən silinsin? (Artıq tətbiq olunmuş dəyişikliklər geri qayıtmır.)`) && update((d) => ({ ...d, orders: d.orders.filter((x) => x.id !== o.id) }))}>Sil</button>
                  </td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={6} className="muted empty">Uyğun əmr yoxdur.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted fine-print">«Tətbiq et»: keçirmə, maaş, ad və xitam əmrləri işçi kartını dəyişir; məzuniyyət, xəstəlik, ezamiyyət və s. əmrləri günləri davamiyyətdə işarələyir ki, maaş hesablamasına düşsün.</p>
      {creating && <NewOrder db={db} update={update} initial={draft || undefined} onClose={() => { setCreating(false); clearDraft?.(); }} />}
    </section>
  );
}
