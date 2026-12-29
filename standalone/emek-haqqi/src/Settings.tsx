import { useEffect, useRef, useState } from "react";
import { normalizeDb, type Db } from "./lib/model";
import { Field, downloadBlob } from "./ui";
import { UpdateSettings } from "./UpdateBar";

export function Settings({ db, update, replace }: { db: Db; update: (fn: (d: Db) => Db) => void; replace: (d: Db) => void }) {
  const [where, setWhere] = useState<{ path: string; backups: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    window.appStore?.info().then(setWhere).catch(() => undefined);
  }, []);
  const set = (key: keyof Db["company"], value: string | number) => update((d) => ({ ...d, company: { ...d.company, [key]: value } }));
  const backup = () => downloadBlob(`emek-haqqi-ehtiyat-${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify(db, null, 2)], { type: "application/json" }));
  const restore = async (f: File | undefined) => {
    if (!f) return;
    try {
      const next = normalizeDb(JSON.parse(await f.text()));
      if (!window.confirm(`Faylda ${next.employees.length} işçi və ${Object.keys(next.months).length} ay var. Hazırkı məlumat bununla əvəz olunsun?`)) return;
      replace(next);
    } catch {
      window.alert("Fayl oxunmadı: bu proqramın ehtiyat nüsxəsi deyil.");
    }
    if (file.current) file.current.value = "";
  };
  return (
    <section className="panel">
      <h3>Şirkət məlumatları</h3>
      <p className="muted fine-print">Haqq-hesab vərəqəsində, əmrlərdə və sənədlərdə görünür.</p>
      <div className="form-grid two">
        <Field label="Şirkətin adı"><input value={db.company.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="VÖEN"><input value={db.company.voen} onChange={(e) => set("voen", e.target.value)} /></Field>
        <Field label="Ünvan"><input value={db.company.address} onChange={(e) => set("address", e.target.value)} /></Field>
        <Field label="Direktor (əmr və sənədlərdə imza)"><input value={db.company.director} onChange={(e) => set("director", e.target.value)} /></Field>
        <Field label="Direktorun vəzifə adı"><input value={db.company.directorTitle} onChange={(e) => set("directorTitle", e.target.value)} /></Field>
        <Field label="Şəhər (əmrin başlığı)"><input value={db.company.city} onChange={(e) => set("city", e.target.value)} /></Field>
        <Field label="Əmək haqqının ödəniş günü (növbəti ayın...)"><input type="number" min={1} max={31} value={db.company.payDay} onChange={(e) => set("payDay", Math.min(31, Math.max(1, Number(e.target.value) || 1)))} /></Field>
      </div>
      <UpdateSettings />
      <h3>Məlumatın saxlanması</h3>
      <p>Bütün məlumat <b>yalnız bu kompüterdə</b> saxlanır və heç yerə göndərilmir.</p>
      {where && (
        <p className="muted fine-print">
          Fayl: <code>{where.path}</code><br />
          Gündəlik avtomatik ehtiyat nüsxələr (son 14 gün): <code>{where.backups}</code>
        </p>
      )}
      <div className="toolbar">
        <button type="button" className="primary" onClick={backup}>Ehtiyat nüsxəni yüklə (.json)</button>
        <button type="button" className="secondary" onClick={() => file.current?.click()}>Ehtiyat nüsxədən bərpa et</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void restore(e.target.files?.[0])} />
      </div>
      <p className="muted fine-print">İşçilərin FİN, IBAN və maaş məlumatı şəxsi məlumatdır: ehtiyat nüsxə faylını etibarlı yerdə saxlayın və başqasına göndərməyin.</p>
    </section>
  );
}
