import { useCallback, useEffect, useRef, useState } from "react";
import { emptyDb, type Db } from "./lib/model";
import { loadDb, saveDb } from "./store";
import { Calculators } from "./Calculators";
import { Employees } from "./Employees";
import { Payroll, currentMonth } from "./Payroll";
import { Settings } from "./Settings";

const TABS = [
  { id: "payroll", label: "Aylıq maaş hesablaması" },
  { id: "employees", label: "İşçilər" },
  { id: "calc", label: "Hesablayıcılar" },
  { id: "settings", label: "Ayarlar" },
] as const;

export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("payroll");
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [month, setMonth] = useState(currentMonth());
  const ready = useRef(false);
  useEffect(() => {
    loadDb().then(({ db: loaded, error: problem }) => {
      setDb(loaded);
      setError(problem);
      ready.current = !problem; // a damaged file is not overwritten
      if (loaded.employees.length) setTab("payroll");
      else setTab("employees");
    });
  }, []);
  // Every change is written to the file a moment later.
  useEffect(() => {
    if (!db || !ready.current) return;
    const timer = window.setTimeout(() => {
      saveDb(db).then(() => setSaved(`Yadda saxlanıldı ${new Date().toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" })}`)).catch(() => setSaved("Yadda saxlanmadı!"));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [db]);
  const update = useCallback((fn: (d: Db) => Db) => setDb((d) => (d ? fn(d) : d)), []);
  const replace = useCallback((d: Db) => { ready.current = true; setError(""); setDb(d); }, []);
  if (!db) return <p className="muted app-main">Yüklənir…</p>;
  return (
    <>
      <header className="app-head">
        <h1>Əmək haqqı hesablayıcısı</h1>
        <p>İşçilər, aylıq maaş cədvəli və Əmək/Vergi Məcəlləsinə görə hesablamalar. Məlumat yalnız bu kompüterdə saxlanır.</p>
      </header>
      <main className="app-main">
        {error && (
          <p className="warn">
            {error}{" "}
            <button type="button" className="secondary" onClick={() => replace(emptyDb())}>Boş məlumatla başla</button>
          </p>
        )}
        <div className="calc-tabs main-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "primary" : "ghost"} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
          <span className="spacer" />
          <small className="muted saved">{saved}</small>
        </div>
        {tab === "payroll" && <Payroll db={db} update={update} month={month} setMonth={setMonth} />}
        {tab === "employees" && <Employees db={db} update={update} />}
        {tab === "calc" && <Calculators employees={db.employees} />}
        {tab === "settings" && <Settings db={db} update={update} replace={replace} />}
      </main>
      <footer className="app-foot">Hesablamalar məlumat xarakterlidir. 2026-cı il dərəcələri.</footer>
    </>
  );
}
