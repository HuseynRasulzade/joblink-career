import { useState } from "react";
import { DOC_KINDS_HR, EMPTY_DOC_OPTIONS, buildHrDocument, hrDocumentHtml, type DocKind, type DocOptions } from "./lib/hr-documents";
import { employeePay } from "./lib/payroll";
import type { Db } from "./lib/model";
import { Field, printHtml } from "./ui";

export function Documents({ db }: { db: Db }) {
  const people = [...db.employees].sort((a, b) => a.name.localeCompare(b.name, "az"));
  const [empId, setEmpId] = useState(people[0]?.id || "");
  const [kind, setKind] = useState<DocKind>("contract");
  const [o, setO] = useState<DocOptions>({ ...EMPTY_DOC_OPTIONS, date: new Date().toISOString().slice(0, 10), payDay: db.company.payDay });
  const e = db.employees.find((x) => x.id === empId) || people[0];
  const set = <K extends keyof DocOptions>(k: K, v: DocOptions[K]) => setO((x) => ({ ...x, [k]: v }));
  const doc = e
    ? buildHrDocument(kind, { name: db.company.name, voen: db.company.voen, address: db.company.address, director: db.company.director }, {
        name: e.name, fin: e.fin, idSeries: e.idSeries, idNumber: e.idNumber, idIssuedBy: e.idIssuedBy, address: e.address, position: e.position, department: e.department, section: e.section, startDate: e.startDate,
        gross: e.salary > 0 ? employeePay(e.salary, e.salaryType, e.sector, e.taxReduction).gross : 0, weekHours: e.weekHours,
      }, { ...o, term: e.contractEnd ? "fixed" : o.term, endDate: o.endDate || e.contractEnd, leaveDays: e.vacationDays || o.leaveDays })
    : null;
  if (!people.length) return <section className="panel"><p className="muted empty">Əvvəlcə işçi əlavə edin.</p></section>;
  return (
    <section className="panel">
      <div className="form-grid two">
        <Field label="İşçi"><select value={e?.id} onChange={(x) => setEmpId(x.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Sənəd"><select value={kind} onChange={(x) => setKind(x.target.value as DocKind)}>{DOC_KINDS_HR.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></Field>
        <Field label="Tarix"><input type="date" value={o.date} onChange={(x) => set("date", x.target.value)} /></Field>
        <Field label="Nömrə"><input value={o.number} onChange={(x) => set("number", x.target.value)} /></Field>
        {kind === "contract" && <>
          <Field label="Sınaq müddəti (ay)"><input type="number" min={0} max={3} value={o.probationMonths} onChange={(x) => set("probationMonths", Number(x.target.value))} /></Field>
          <Field label="İş yeri"><input value={o.workPlace} onChange={(x) => set("workPlace", x.target.value)} /></Field>
        </>}
        {kind === "addendum" && <>
          <Field label="Dəyişiklik tarixi"><input type="date" value={o.changeFrom} onChange={(x) => set("changeFrom", x.target.value)} /></Field>
          <Field label="Yeni vəzifə"><input value={o.newPosition} onChange={(x) => set("newPosition", x.target.value)} /></Field>
          <Field label="Yeni gross maaş"><input value={o.newGross} onChange={(x) => set("newGross", x.target.value)} /></Field>
          <Field label="Yeni iş saatı (həftəlik)"><input value={o.newHours} onChange={(x) => set("newHours", x.target.value)} /></Field>
          <Field label="Səbəb"><input value={o.changeReason} onChange={(x) => set("changeReason", x.target.value)} /></Field>
        </>}
        {kind === "certificate" && <>
          <Field label="Harada təqdim olunur"><input value={o.purpose} onChange={(x) => set("purpose", x.target.value)} /></Field>
          <label className="check-row"><input type="checkbox" checked={o.withSalary} onChange={(x) => set("withSalary", x.target.checked)} /> Arayışda maaş göstərilsin</label>
        </>}
        {kind === "liability" && <Field label="Etibar edilən dəyərlilər"><input value={o.valuables} onChange={(x) => set("valuables", x.target.value)} /></Field>}
      </div>
      {!db.company.name && <p className="warn">Şirkət adı, VÖEN və direktor «Ayarlar»da yazılmayıb: boş xanalar qalacaq.</p>}
      {doc && (
        <>
          <h4>{doc.title}</h4>
          <div className="doc-preview">{doc.sections.map((s, i) => <div key={i}>{s.heading && <h5>{s.heading}</h5>}{s.paragraphs.map((p, j) => <p key={j}>{p}</p>)}</div>)}</div>
          <div className="modal-actions"><button type="button" className="primary" onClick={() => printHtml(hrDocumentHtml(doc))}>Çap et / PDF</button></div>
        </>
      )}
    </section>
  );
}
