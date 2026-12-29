import { useCallback, useEffect, useRef, useState } from "react";
import { emptyDb, type Db } from "./lib/model";
import { loadDb, saveDb } from "./store";
import { Calculators } from "./Calculators";
import { Employees } from "./Employees";
import { Payroll, currentMonth } from "./Payroll";
import { Settings } from "./Settings";
import { Orders } from "./Orders";
import { Structure } from "./Structure";
import { LeavePlan } from "./LeavePlan";
import { Timesheet } from "./Timesheet";
import { Documents } from "./Documents";
import { StaffPlan } from "./StaffPlan";
import { Shifts } from "./Shifts";
import { Home } from "./Home";
import { ExcelPage } from "./ExcelPage";
import { CalendarPage } from "./CalendarPage";
import { setCompanyCalendar } from "./lib/calendar-az";
import { UpdateBar } from "./UpdateBar";
import type { OrderKind } from "./lib/orders";

const TABS = [
  { id: "home", label: "Ana səhifə" },
  { id: "employees", label: "İşçilər" },
  { id: "orders", label: "Kadr əmrləri" },
  { id: "leave", label: "Məzuniyyət qrafiki" },
  { id: "timesheet", label: "Tabel" },
  { id: "shifts", label: "Növbə cədvəli" },
  { id: "plan", label: "Ştat planı" },
  { id: "docs", label: "Sənədlər" },
  { id: "structure", label: "Struktur" },
  { id: "calendar", label: "İstehsalat təqvimi" },
  { id: "excel", label: "Excel" },
  { id: "payroll", label: "Aylıq maaş" },
  { id: "calc", label: "Hesablayıcılar" },
  { id: "settings", label: "Ayarlar" },
] as const;

export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("home");
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [month, setMonth] = useState(currentMonth());
  const [draft, setDraft] = useState<{ employeeId: string; kind: OrderKind } | null>(null);
  const openOrder = useCallback((employeeId: string, kind: OrderKind) => { setDraft({ employeeId, kind }); setTab("orders"); }, []);
  const ready = useRef(false);
  useEffect(() => {
    loadDb().then(({ db: loaded, error: problem }) => {
      setDb(loaded);
      setError(problem);
      ready.current = !problem; // a damaged file is not overwritten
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
  setCompanyCalendar(db.calendar);
  return (
    <>
      <header className="app-head">
        <h1>Kadr və əmək haqqı</h1>
        <p>İşçi reyestri, kadr əmrləri, məzuniyyət qrafiki, tabel, sənədlər və maaş hesablaması. Məlumat yalnız bu kompüterdə saxlanır.</p>
      </header>
      <UpdateBar />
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
        {tab === "home" && <Home db={db} go={(t) => setTab(t as typeof tab)} />}
        {tab === "employees" && <Employees db={db} update={update} openOrder={openOrder} />}
        {tab === "orders" && <Orders key={draft ? draft.employeeId + draft.kind : "list"} db={db} update={update} draft={draft} clearDraft={() => setDraft(null)} />}
        {tab === "leave" && <LeavePlan db={db} update={update} />}
        {tab === "timesheet" && <Timesheet db={db} update={update} month={month} setMonth={setMonth} />}
        {tab === "shifts" && <Shifts db={db} update={update} month={month} setMonth={setMonth} />}
        {tab === "plan" && <StaffPlan db={db} update={update} />}
        {tab === "calendar" && <CalendarPage db={db} update={update} />}
        {tab === "excel" && <ExcelPage db={db} update={update} month={month} />}
        {tab === "docs" && <Documents db={db} />}
        {tab === "structure" && <Structure db={db} update={update} />}
        {tab === "payroll" && <Payroll db={db} update={update} month={month} setMonth={setMonth} />}
        {tab === "calc" && <Calculators employees={db.employees} />}
        {tab === "settings" && <Settings db={db} update={update} replace={replace} />}
      </main>
      <footer className="app-foot">Hesablamalar məlumat xarakterlidir. 2026-cı il dərəcələri.</footer>
    </>
  );
}
