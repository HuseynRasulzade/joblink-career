import { useMemo, useState } from "react";
import { newEmployee, type Db, type Employee } from "./lib/model";
import { employeePay, vacationBalance } from "./lib/payroll";
import type { OrderKind } from "./lib/orders";
import { checkSalary } from "./lib/staff-plan";
import { Field, Modal, azn, dmy, downloadXlsx } from "./ui";

const REDUCTIONS: [number, string][] = [
  [0, "Güzəşt yoxdur"], [50, "50 — himayəsində azı 3 nəfər"], [100, "100 — məcburi köçkün və s."], [200, "200 — əlillik 61–100%, əlilliyi olan uşaq"],
  [250, "250 — 200 + himayəsində 3 nəfər"], [400, "400 — qəhrəman, müharibə veteranı və s."], [450, "450 — 400 + himayəsində 3 nəfər"], [800, "800 — şəhid ailəsi"], [850, "850 — 800 + himayəsində 3 nəfər"],
];

function EmployeeForm({ initial, onSave, onClose, db }: { initial: Employee; onSave: (e: Employee) => void; onClose: () => void; db: Db }) {
  const [e, setE] = useState<Employee>(initial);
  const set = <K extends keyof Employee>(key: K, value: Employee[K]) => setE((x) => ({ ...x, [key]: value }));
  const pay = e.salary > 0 ? employeePay(e.salary, e.salaryType, e.sector, e.taxReduction) : null;
  const bandWarning = pay && db.staffPlan.length ? checkSalary(db.staffPlan, { id: e.id, department: e.department, section: e.section, position: e.position }, pay.gross) : "";
  const problem = !e.name.trim() ? "Ad soyad yazın." : !e.startDate ? "İşə qəbul tarixini yazın." : e.status === "left" && !e.endDate ? "İşdən çıxma tarixini yazın." : e.endDate && e.endDate < e.startDate ? "İşdən çıxma tarixi işə qəbuldan əvvəl ola bilməz." : e.iban && !/^AZ\d{2}[A-Z0-9]{24}$/i.test(e.iban.replace(/\s/g, "")) ? "IBAN AZ ilə başlayan 28 simvol olmalıdır." : "";
  return (
    <Modal title={initial.name ? `İşçi: ${initial.name}` : "Yeni işçi"} onClose={onClose} wide>
      <div className="form-grid two">
        <Field label="Ad, soyad, ata adı"><input value={e.name} onChange={(x) => set("name", x.target.value)} autoFocus /></Field>
        <Field label="FİN"><input value={e.fin} maxLength={7} onChange={(x) => set("fin", x.target.value.toUpperCase())} /></Field>
        <Field label="Vəzifə"><input list="dl-position" value={e.position} onChange={(x) => set("position", x.target.value)} /></Field>
        <Field label="Departament"><input list="dl-department" value={e.department} onChange={(x) => set("department", x.target.value)} /></Field>
        <Field label="Şöbə"><input list="dl-section" value={e.section} onChange={(x) => set("section", x.target.value)} /></Field>
        <Field label="Doğum tarixi"><input type="date" value={e.birthDate} onChange={(x) => set("birthDate", x.target.value)} /></Field>
        <Field label="Telefon"><input value={e.phone} onChange={(x) => set("phone", x.target.value)} /></Field>
        <Field label="Ünvan"><input value={e.address} onChange={(x) => set("address", x.target.value)} /></Field>
        <Field label="Şəxsiyyət vəsiqəsi: seriya"><input value={e.idSeries} onChange={(x) => set("idSeries", x.target.value.toUpperCase())} /></Field>
        <Field label="Şəxsiyyət vəsiqəsi: nömrə"><input value={e.idNumber} onChange={(x) => set("idNumber", x.target.value)} /></Field>
        <Field label="Vəsiqəni verən orqan"><input value={e.idIssuedBy} onChange={(x) => set("idIssuedBy", x.target.value)} /></Field>
        <Field label="Sınaq müddətinin sonu"><input type="date" value={e.probationEnd} onChange={(x) => set("probationEnd", x.target.value)} /></Field>
        <Field label="Müqavilənin bitmə tarixi (müddətsizdirsə boş)"><input type="date" value={e.contractEnd} onChange={(x) => set("contractEnd", x.target.value)} /></Field>
        <Field label="İşə qəbul tarixi"><input type="date" value={e.startDate} onChange={(x) => set("startDate", x.target.value)} /></Field>
        <Field label="Vəziyyət">
          <select value={e.status} onChange={(x) => setE((v) => ({ ...v, status: x.target.value as Employee["status"], endDate: x.target.value === "active" ? "" : v.endDate }))}>
            <option value="active">İşləyir</option>
            <option value="left">İşdən çıxıb</option>
          </select>
        </Field>
        {e.status === "left" && <Field label="Son iş günü"><input type="date" value={e.endDate} onChange={(x) => set("endDate", x.target.value)} /></Field>}
        <Field label="Maaş növü">
          <select value={e.salaryType} onChange={(x) => set("salaryType", x.target.value as Employee["salaryType"])}>
            <option value="gross">Gross (vergilərdən əvvəl)</option>
            <option value="net">Net (ələ keçən)</option>
          </select>
        </Field>
        <Field label="Aylıq maaş (AZN)"><input type="number" min={0} step="0.01" value={e.salary} onChange={(x) => set("salary", Number(x.target.value))} /></Field>
        <Field label="Sektor">
          <select value={e.sector} onChange={(x) => set("sector", x.target.value as Employee["sector"])}>
            <option value="private">Qeyri-neft özəl sektor</option>
            <option value="public">Dövlət / neft-qaz sektoru</option>
          </select>
        </Field>
        <Field label="Vergi güzəşti">
          <select value={e.taxReduction} onChange={(x) => set("taxReduction", Number(x.target.value))}>
            {REDUCTIONS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </Field>
        <Field label="İş həftəsi (saat)">
          <select value={e.weekHours} onChange={(x) => set("weekHours", Number(x.target.value))}>
            <option value={40}>40 (standart)</option>
            <option value={36}>36 (ixtisaslaşdırılmış qısaldılmış)</option>
            <option value={24}>24 (zərərli şərait və s.)</option>
          </select>
        </Field>
        <Field label="IBAN (bank reyestri üçün)"><input value={e.iban} onChange={(x) => set("iban", x.target.value.toUpperCase())} placeholder="AZ00 XXXX 0000 0000 0000 0000 0000" /></Field>
        <Field label="Gecə işi əlavəsi (%, müqaviləyə görə)"><input type="number" min={0} max={300} value={e.nightPercent} onChange={(x) => set("nightPercent", Number(x.target.value))} /></Field>
        <Field label="Əsas məzuniyyət (gün/il)"><input type="number" min={0} max={90} value={e.vacationDays} onChange={(x) => set("vacationDays", Number(x.target.value))} /></Field>
        <Field label="İstifadə olunmuş məzuniyyət (gün)"><input type="number" min={0} value={e.vacationUsed} onChange={(x) => set("vacationUsed", Number(x.target.value))} /></Field>
        <Field label="Bu işdən əvvəl sığorta stajı (ay)"><input type="number" min={0} value={e.insuranceBefore} onChange={(x) => set("insuranceBefore", Number(x.target.value))} /></Field>
        <Field label="Qeyd"><input value={e.note} onChange={(x) => set("note", x.target.value)} /></Field>
      </div>
      <datalist id="dl-position">{db.structure.positions.map((n) => <option key={n} value={n} />)}</datalist>
      <datalist id="dl-department">{db.structure.departments.map((d) => <option key={d.name} value={d.name} />)}</datalist>
      <datalist id="dl-section">{(db.structure.departments.find((d) => d.name === e.department)?.sections || []).map((n) => <option key={n} value={n} />)}</datalist>
      {pay && (
        <p className="muted fine-print">
          Gross {azn(pay.gross)} · gəlir vergisi {azn(pay.incomeTax)} · işçi ayırmaları {azn(pay.employeeSocial + pay.employeeUnemployment + pay.employeeMedical)} · net {azn(pay.net)} · işəgötürən xərci {azn(pay.employerCost)}
        </p>
      )}
      {bandWarning && <p className="warn">{bandWarning}</p>}
      {problem && <p className="warn">{problem}</p>}
      <div className="modal-actions">
        <button type="button" className="ghost" onClick={onClose}>Ləğv et</button>
        <button type="button" className="primary" disabled={!!problem} onClick={() => onSave({ ...e, name: e.name.trim() })}>Yadda saxla</button>
      </div>
    </Modal>
  );
}

// Dates typed as 15.03.2024 or 2024-03-15.
const toIso = (text: string) => {
  const t = text.trim();
  const dmyMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(t);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, "0")}-${dmyMatch[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : "";
};
// Rows copied from Excel: name, FİN, position, department, start date, salary, gross/net, IBAN (a header row is skipped).
export function parsePasted(text: string): { people: Employee[]; issues: string[] } {
  const people: Employee[] = [];
  const issues: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const c = line.split(/\t|;/).map((x) => x.trim());
    if (i === 0 && /ad|name/i.test(c[0]) && Number.isNaN(Number((c[5] || "").replace(",", ".")))) return;
    const salary = Number((c[5] || "").replace(/\s/g, "").replace(",", "."));
    const start = toIso(c[4] || "");
    if (!c[0]) return void issues.push(`Sətir ${i + 1}: ad yoxdur.`);
    if (!Number.isFinite(salary) || salary <= 0) return void issues.push(`Sətir ${i + 1} (${c[0]}): maaş düzgün deyil.`);
    if (!start) return void issues.push(`Sətir ${i + 1} (${c[0]}): işə qəbul tarixi düzgün deyil (15.03.2024).`);
    people.push({ ...newEmployee(), name: c[0], fin: (c[1] || "").toUpperCase(), position: c[2] || "", department: c[3] || "", startDate: start, salary, salaryType: /net/i.test(c[6] || "") ? "net" : "gross", iban: (c[7] || "").replace(/\s/g, "").toUpperCase() });
  });
  return { people, issues };
}

export function Employees({ db, update, openOrder }: { db: Db; update: (fn: (d: Db) => Db) => void; openOrder?: (employeeId: string, kind: OrderKind) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"active" | "left" | "all">("active");
  const [editing, setEditing] = useState<Employee | null>(null);
  const [importing, setImporting] = useState(false);
  const [pasted, setPasted] = useState("");
  const list = useMemo(() => {
    const needle = query.toLocaleLowerCase("az").trim();
    return db.employees
      .filter((e) => (filter === "all" ? true : e.status === filter))
      .filter((e) => !needle || `${e.name} ${e.fin} ${e.position} ${e.department}`.toLocaleLowerCase("az").includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name, "az"));
  }, [db.employees, query, filter]);
  const save = (e: Employee) => {
    const isNew = !db.employees.some((x) => x.id === e.id);
    update((d) => ({ ...d, employees: d.employees.some((x) => x.id === e.id) ? d.employees.map((x) => (x.id === e.id ? e : x)) : [...d.employees, e] }));
    setEditing(null);
    if (isNew && openOrder && !db.orders.some((o) => o.employeeId === e.id && o.kind === "hire") && window.confirm(`«${e.name}» üçün işə qəbul əmri hazırlansın?`)) openOrder(e.id, "hire");
  };
  const remove = (e: Employee) => {
    if (!window.confirm(`«${e.name}» silinsin? Bu işçinin bütün aylardakı davamiyyəti və əlavələri də silinəcək. (İşdən çıxan işçini silmək əvəzinə «İşdən çıxıb» vəziyyətinə keçirmək məsləhətdir.)`)) return;
    update((d) => {
      const months = Object.fromEntries(Object.entries(d.months).map(([k, m]) => {
        const strip = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([id]) => id !== e.id));
        return [k, { marks: strip(m.marks), inputs: strip(m.inputs), advances: strip(m.advances), average: strip(m.average), paid: strip(m.paid) }];
      }));
      return { ...d, employees: d.employees.filter((x) => x.id !== e.id), months, shifts: { ...d.shifts, days: Object.fromEntries(Object.entries(d.shifts.days).filter(([id]) => id !== e.id)) } };
    });
  };
  const parsed = importing ? parsePasted(pasted) : { people: [], issues: [] };
  const exportList = () =>
    downloadXlsx(`iscilər-${new Date().toISOString().slice(0, 10)}.xlsx`, ["Ad, soyad", "FİN", "Vəzifə", "Şöbə", "İşə qəbul", "Son iş günü", "Maaş", "Növ", "Sektor", "IBAN", "Vəziyyət"],
      db.employees.map((e) => [e.name, e.fin, e.position, e.department, dmy(e.startDate), dmy(e.endDate), e.salary, e.salaryType === "net" ? "net" : "gross", e.sector === "public" ? "dövlət/neft-qaz" : "özəl", e.iban, e.status === "left" ? "çıxıb" : "işləyir"]), "İşçilər");
  return (
    <section className="panel">
      <div className="toolbar">
        <input className="search" placeholder="Ad, FİN, vəzifə və ya şöbə axtar" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Vəziyyət">
          <option value="active">İşləyənlər</option>
          <option value="left">İşdən çıxanlar</option>
          <option value="all">Hamısı</option>
        </select>
        <span className="spacer" />
        <button type="button" className="secondary" onClick={() => setImporting(true)}>Excel-dən yapışdır</button>
        <button type="button" className="secondary" disabled={!db.employees.length} onClick={exportList}>Excel-ə çıxar</button>
        <button type="button" className="primary" onClick={() => setEditing(newEmployee())}>+ Yeni işçi</button>
      </div>
      {!db.employees.length ? (
        <p className="muted empty">Hələ işçi yoxdur. «Yeni işçi» düyməsini basın və ya işçi siyahısını Excel-dən kopyalayıb yapışdırın.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table list">
            <thead>
              <tr><th>Ad, soyad</th><th>Vəzifə / şöbə</th><th>İşə qəbul</th><th>Maaş</th><th>Net</th><th>Məzuniyyət qalığı</th><th /></tr>
            </thead>
            <tbody>
              {list.map((e) => {
                const pay = e.salary > 0 ? employeePay(e.salary, e.salaryType, e.sector, e.taxReduction) : null;
                return (
                  <tr key={e.id} className={e.status === "left" ? "left" : undefined}>
                    <td><b>{e.name}</b>{e.fin && <small className="muted"> · {e.fin}</small>}{e.status === "left" && <small className="tag">çıxıb {dmy(e.endDate)}</small>}</td>
                    <td>{e.position || "—"}{e.department && <small className="muted"> · {e.department}</small>}</td>
                    <td>{dmy(e.startDate)}</td>
                    <td className="r">{azn(pay?.gross || 0)}{e.salaryType === "net" && <small className="muted"> (net verilib)</small>}</td>
                    <td className="r">{azn(pay?.net || 0)}</td>
                    <td className="r">{e.status === "left" ? "—" : `${vacationBalance({ start: e.startDate, end: e.endDate, entitlement: e.vacationDays, used: e.vacationUsed }, new Date().toISOString().slice(0, 10)).remaining} gün`}</td>
                    <td className="actions">{openOrder && e.status === "active" && <button type="button" onClick={() => openOrder(e.id, "vacation")}>Əmr</button>}<button type="button" onClick={() => setEditing(e)}>Düzəliş</button><button type="button" className="danger" onClick={() => remove(e)}>Sil</button></td>
                  </tr>
                );
              })}
              {!list.length && <tr><td colSpan={7} className="muted empty">Bu süzgəcə uyğun işçi yoxdur.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {editing && <EmployeeForm db={db} key={editing.id} initial={editing} onSave={save} onClose={() => setEditing(null)} />}
      {importing && (
        <Modal title="İşçiləri Excel-dən yapışdır" onClose={() => setImporting(false)} wide>
          <p className="muted fine-print">Excel-də sütunları bu sırada seçib kopyalayın: <b>Ad soyad · FİN · Vəzifə · Şöbə · İşə qəbul tarixi · Maaş · gross/net · IBAN</b> (axırıncı iki sütun boş ola bilər). Sonra buraya yapışdırın.</p>
          <textarea rows={8} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"Əliyev Əli Əli oğlu\tAB12345\tMühasib\tMaliyyə\t15.03.2024\t1500\tgross\tAZ21NABZ00000000137010001944"} />
          {parsed.issues.map((t) => <p key={t} className="warn">{t}</p>)}
          <p className="muted">{parsed.people.length} işçi əlavə olunacaq.</p>
          <div className="modal-actions">
            <button type="button" className="ghost" onClick={() => setImporting(false)}>Ləğv et</button>
            <button type="button" className="primary" disabled={!parsed.people.length} onClick={() => { update((d) => ({ ...d, employees: [...d.employees, ...parsed.people] })); setImporting(false); setPasted(""); }}>Əlavə et</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
