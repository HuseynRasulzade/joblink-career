import { useRef, useState } from "react";
import { allSheets } from "./lib/export-all";
import { SHEETS, applySheet, parseSheet, templateRows, type Parsed, type SheetKind } from "./lib/sheets";
import { createXlsxBook } from "./lib/xlsx";
import { parseCsv, readXlsx } from "./lib/xlsx-read";
import type { Db } from "./lib/model";
import { Field, downloadBlob, downloadXlsx } from "./ui";

export function ExcelPage({ db, update, month }: { db: Db; update: (fn: (d: Db) => Db) => void; month: string }) {
  const [kind, setKind] = useState<SheetKind>("employees");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState("");
  const [m, setM] = useState(month);
  const input = useRef<HTMLInputElement>(null);
  const spec = SHEETS[kind];
  const reset = () => { setParsed(null); setFileName(""); setResult(""); if (input.current) input.current.value = ""; };
  const load = async (file: File | undefined) => {
    if (!file) return;
    setResult("");
    setFileName(file.name);
    try {
      const rows = /\.csv$/i.test(file.name) ? parseCsv(await file.text()) : readXlsx(new Uint8Array(await file.arrayBuffer()));
      setParsed(parseSheet(kind, rows, db));
    } catch (e) {
      setParsed({ items: [], issues: [`Fayl oxunmadı: ${e instanceof Error ? e.message : "naməlum xəta"}. .xlsx və ya .csv fayl seçin.`], head: [], body: [] });
    }
  };
  const apply = () => {
    if (!parsed || !parsed.items.length) return;
    const r = applySheet(kind, parsed.items, db, m);
    update(() => r.db);
    setResult(r.note);
    setParsed(null);
    setFileName("");
    if (input.current) input.current.value = "";
  };
  return (
    <section className="panel">
      <h3>Excel-dən yükləmə</h3>
      <div className="form-grid two">
        <Field label="Nə yüklənir">
          <select value={kind} onChange={(e) => { setKind(e.target.value as SheetKind); reset(); }}>
            {(Object.keys(SHEETS) as SheetKind[]).map((k) => <option key={k} value={k}>{SHEETS[k].label}</option>)}
          </select>
        </Field>
        {spec.monthly && <Field label="Hansı ay üçün"><input type="month" value={m} onChange={(e) => e.target.value && setM(e.target.value)} /></Field>}
      </div>
      <p className="muted fine-print">{spec.note} Tarixlər 15.03.2024 kimi yazılır. Başlıq sətri şablondakı kimi olmalıdır; sütunların yeri fərqli ola bilər.</p>
      <div className="toolbar">
        <button type="button" className="secondary" onClick={() => { const t = templateRows(kind); downloadXlsx(spec.file, t.headers, t.rows, "Şablon"); }}>1. Şablonu yüklə</button>
        <button type="button" className="secondary" onClick={() => input.current?.click()}>2. Doldurulmuş faylı seç (.xlsx / .csv)</button>
        <input ref={input} type="file" hidden accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => void load(e.target.files?.[0])} />
        {fileName && <span className="muted">{fileName}</span>}
      </div>
      {parsed && (
        <>
          {parsed.issues.length > 0 && <div className="warn"><b>{parsed.issues.length} xəta:</b> bu sətirlər yüklənməyəcək.<ul>{parsed.issues.slice(0, 30).map((t, i) => <li key={i}>{t}</li>)}</ul>{parsed.issues.length > 30 && <small>… və daha {parsed.issues.length - 30}</small>}</div>}
          {parsed.items.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table list"><thead><tr>{parsed.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>{parsed.body.slice(0, 15).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
              {parsed.body.length > 15 && <p className="muted fine-print">İlk 15 sətir göstərilib, cəmi {parsed.body.length}.</p>}
            </div>
          )}
          <div className="modal-actions">
            <button type="button" className="ghost" onClick={reset}>Ləğv et</button>
            <button type="button" className="primary" disabled={!parsed.items.length} onClick={apply}>3. {parsed.items.length} sətri tətbiq et</button>
          </div>
        </>
      )}
      {result && <p className="ok-note">{result}</p>}
      <h3>Bütün məlumatı Excel-ə çıxar</h3>
      <p className="muted fine-print">Bir fayl, bir neçə vərəq: işçilər, struktur, vəzifələr, ştat, əmrlər, məzuniyyət qrafiki, davamiyyət, növbələr, işlənmiş aylar üzrə maaş, şirkət təqvimi.</p>
      <div className="toolbar">
        <button type="button" className="primary" disabled={!db.employees.length} onClick={() => downloadBlob(`kadr-butun-melumat-${new Date().toISOString().slice(0, 10)}.xlsx`, new Blob([createXlsxBook(allSheets(db)) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))}>Hamısını Excel-ə çıxar</button>
      </div>
    </section>
  );
}
