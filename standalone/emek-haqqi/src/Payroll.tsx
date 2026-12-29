import { useMemo, useState } from "react";
import { ATTENDANCE_CODES, attendanceCode, monthDays } from "./lib/calendar-az";
import { cleanInputs, paymentDate, type OtherDeduction } from "./lib/payroll-calc";
import { payslipHtml, monthLabel, type SlipData } from "./lib/payslip-html";
import { emptyMonth, type Db, type Employee, type MonthData } from "./lib/model";
import { checkPayroll, type CheckRow } from "./lib/payroll-check";
import { employedIn, historyAverage, monthRange, payForMonth, totalsOf, type MonthPay } from "./lib/payroll-month";
import { Field, Modal, azn, dmy, downloadXlsx, num2, printHtml } from "./ui";

export const currentMonth = () => new Date().toISOString().slice(0, 7);
const WEEKDAYS = ["B", "B.e", "Ç.a", "Ç", "C.a", "C", "Ş"]; // Sunday first

function slipOf(db: Db, p: MonthPay, month: string): SlipData {
  const e = p.employee;
  const x = p.result;
  const salaryPaid = p.paid ? x.toPay : 0;
  const nextMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1));
  return {
    company: db.company.name || "—",
    month,
    approved: p.paid,
    payDate: paymentDate(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth() + 1, db.company.payDay),
    row: {
      name: e.name, position: e.position, department: e.department, startDate: e.startDate, fin: e.fin, iban: e.iban,
      monthlySalary: p.gross, weekHours: e.weekHours, advances: x.advances, salaryPaid, outstanding: Math.max(0, Math.round((x.toPay - salaryPaid) * 100) / 100),
      annual: x.vacationDays > 0 ? { months: p.averageMonths || 12, estimated: p.estimatedAverage, averageMonthly: p.average, calendarDays: p.vacationCalendarDays } : null,
      inputs: { overtimeHours: 0, restDayHours: 0, restDayWithinNorm: true, nightHours: 0, nightPercent: 0, note: "", ...(db.months[month]?.inputs[e.id] as object | undefined) },
      payments: [],
      result: x,
    },
  };
}

export function AttendanceModal({ employee, month, data, onSave, onClose }: { employee: Employee; month: string; data: MonthData; onSave: (marks: Record<string, string>) => void; onClose: () => void }) {
  const r = monthRange(month);
  const days = useMemo(() => monthDays(r.year, r.month), [r.year, r.month]);
  const [marks, setMarks] = useState<Record<string, string>>({ ...(data.marks[employee.id] || {}) });
  const [code, setCode] = useState("annual");
  const [from, setFrom] = useState(r.first);
  const [to, setTo] = useState(r.first);
  const apply = (value: string) => {
    if (!from || !to || to < from) return window.alert("Tarix aralığı düzgün deyil.");
    setMarks((m) => {
      const next = { ...m };
      for (const d of days) {
        if (d.date < from || d.date > to) continue;
        // Rest days and holidays are marked only when they are worked (a trip, work on a day off).
        if (d.off && !["work", "remote", "trip", "training"].includes(value) && value !== "") continue;
        if (value === "" || (!d.off && value === "work")) delete next[d.date];
        else next[d.date] = value;
      }
      return next;
    });
  };
  const groups = [...new Set(ATTENDANCE_CODES.map((c) => c.group))];
  const counts = Object.values(marks).reduce<Record<string, number>>((a, c) => ({ ...a, [c]: (a[c] || 0) + 1 }), {});
  return (
    <Modal title={`Davamiyyət: ${employee.name} — ${monthLabel(month)}`} onClose={onClose} wide>
      <p className="muted fine-print">İşçi hər iş günündə işdə sayılır. Yalnız fərqli günləri (məzuniyyət, xəstəlik, üzrsüz yoxluq və s.) tarix aralığı ilə qeyd edin.</p>
      <div className="att-form">
        <Field label="Qeyd növü">
          <select value={code} onChange={(e) => setCode(e.target.value)}>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {ATTENDANCE_CODES.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="Başlanğıc"><input type="date" min={r.first} max={r.last} value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></Field>
        <Field label="Son gün"><input type="date" min={r.first} max={r.last} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <div className="att-buttons">
          <button type="button" className="primary" onClick={() => apply(code)}>Tətbiq et</button>
          <button type="button" className="secondary" onClick={() => apply("")}>Aralığı təmizlə</button>
        </div>
      </div>
      <div className="cal">
        {days.map((d) => {
          const m = marks[d.date] || "";
          const c = attendanceCode(m);
          return (
            <button type="button" key={d.date} className={`cal-day${d.off ? " off" : ""}${m ? " marked" : ""}`} title={`${dmy(d.date)}${d.label ? ` — ${d.label}` : ""}${c ? ` — ${c.label}` : ""}`} onClick={() => { setFrom(d.date); setTo(d.date); }}>
              <small>{WEEKDAYS[d.weekday]}</small>
              <b>{Number(d.date.slice(8))}</b>
              <span>{c ? c.short : d.off ? "·" : ""}</span>
            </button>
          );
        })}
      </div>
      <p className="muted fine-print">
        {Object.entries(counts).map(([k, n]) => `${attendanceCode(k)?.label || k}: ${n}`).join(" · ") || "Qeyd yoxdur: bütün iş günləri işlənib."}
      </p>
      <div className="modal-actions">
        <button type="button" className="ghost" onClick={onClose}>Ləğv et</button>
        <button type="button" className="primary" onClick={() => onSave(marks)}>Yadda saxla</button>
      </div>
    </Modal>
  );
}

function ExtrasModal({ employee, month, data, onSave, onClose }: { employee: Employee; month: string; data: MonthData; onSave: (patch: { inputs: Partial<ReturnType<typeof cleanInputs>>; advance: number; average: number }) => void; onClose: () => void }) {
  const start = cleanInputs(data.inputs[employee.id] || {});
  const [bonus, setBonus] = useState(start.bonus);
  const [allowance, setAllowance] = useState(start.allowance);
  const [overtime, setOvertime] = useState(start.overtimeHours);
  const [rest, setRest] = useState(start.restDayHours);
  const [restWithin, setRestWithin] = useState(start.restDayWithinNorm);
  const [night, setNight] = useState(start.nightHours);
  const [deductions, setDeductions] = useState<OtherDeduction[]>(start.deductions);
  const [note, setNote] = useState(start.note);
  const [advance, setAdvance] = useState(Number(data.advances[employee.id]) || 0);
  const [average, setAverage] = useState(Number(data.average[employee.id]) || 0);
  return (
    <Modal title={`Əlavələr və tutulmalar: ${employee.name} — ${monthLabel(month)}`} onClose={onClose} wide>
      <div className="form-grid two">
        <Field label="Mükafat (AZN)"><input type="number" min={0} step="0.01" value={bonus} onChange={(e) => setBonus(Number(e.target.value))} /></Field>
        <Field label="Əlavə ödəniş / müavinət (AZN)"><input type="number" min={0} step="0.01" value={allowance} onChange={(e) => setAllowance(Number(e.target.value))} /></Field>
        <Field label="Artıq iş (saat, 1.5 qat)"><input type="number" min={0} step="0.5" value={overtime} onChange={(e) => setOvertime(Number(e.target.value))} /></Field>
        <Field label="İstirahət/bayram günü işi (saat)"><input type="number" min={0} step="0.5" value={rest} onChange={(e) => setRest(Number(e.target.value))} /></Field>
        <label className="check-row"><input type="checkbox" checked={restWithin} onChange={(e) => setRestWithin(e.target.checked)} /> İstirahət günü işi norma daxilindədir</label>
        <Field label="Gecə işi (saat)"><input type="number" min={0} step="0.5" value={night} onChange={(e) => setNight(Number(e.target.value))} /></Field>
        <Field label="Ödənilmiş avans (AZN)"><input type="number" min={0} step="0.01" value={advance} onChange={(e) => setAdvance(Number(e.target.value))} /></Field>
        <Field label="Əvvəlki 12 ayın orta aylıq maaşı (AZN; boşdursa proqram işlədiyi əvvəlki aylardan hesablayır)"><input type="number" min={0} step="0.01" value={average} onChange={(e) => setAverage(Number(e.target.value))} /></Field>
      </div>
      <h4>Tutulmalar</h4>
      {deductions.map((d, i) => (
        <div className="ded" key={i}>
          <input placeholder="Nə üçün (məs. borc, icra sənədi)" value={d.label} onChange={(e) => setDeductions(deductions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <input type="number" min={0} step="0.01" value={d.amount} onChange={(e) => setDeductions(deductions.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) } : x)))} aria-label="Məbləğ" />
          <select value={d.kind} onChange={(e) => setDeductions(deductions.map((x, j) => (j === i ? { ...x, kind: e.target.value as OtherDeduction["kind"] } : x)))}>
            <option value="general">Ümumi (20%-dək)</option>
            <option value="writ">İcra sənədi (50%-dək)</option>
            <option value="alimony">Aliment və s. (70%-dək)</option>
          </select>
          <button type="button" className="danger" onClick={() => setDeductions(deductions.filter((_, j) => j !== i))}>Sil</button>
        </div>
      ))}
      <button type="button" className="secondary" onClick={() => setDeductions([...deductions, { label: "", amount: 0, kind: "general" }])}>+ Tutulma əlavə et</button>
      <Field label="Qeyd (haqq-hesab vərəqəsində görünür)"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="modal-actions">
        <button type="button" className="ghost" onClick={onClose}>Ləğv et</button>
        <button type="button" className="primary" onClick={() => onSave({ inputs: { bonus, allowance, overtimeHours: overtime, restDayHours: rest, restDayWithinNorm: restWithin, nightHours: night, deductions, note }, advance, average })}>Yadda saxla</button>
      </div>
    </Modal>
  );
}

export function Payroll({ db, update, month, setMonth }: { db: Db; update: (fn: (d: Db) => Db) => void; month: string; setMonth: (m: string) => void }) {
  const [att, setAtt] = useState<Employee | null>(null);
  const [extras, setExtras] = useState<Employee | null>(null);
  const data = db.months[month] || emptyMonth();
  const rows = useMemo(() => db.employees.filter((e) => employedIn(e, month) && e.salary > 0).sort((a, b) => a.name.localeCompare(b.name, "az")).map((e) => payForMonth(e, month, data, historyAverage(db, e, month))), [db.employees, db.months, db.calendar, month, data]);
  const prevMonth = (() => { const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)); return d.toISOString().slice(0, 7); })();
  const toCheck = (p: MonthPay): CheckRow => ({ employeeId: p.employee.id, name: p.employee.name, monthlySalary: p.gross, payMethod: "bank", iban: p.employee.iban, card: "", status: p.employee.status, result: { gross: p.result.gross, net: p.result.net, toPay: p.result.toPay, advanceExcess: p.result.advanceExcess, workedDays: p.result.workedDays, paidLeaveDays: p.result.paidLeaveDays, downtimeDays: p.result.downtimeDays, benefitDays: p.result.benefitDays, unpaidDays: p.result.unpaidDays, normDays: p.result.normDays } });
  const check = useMemo(() => {
    const before = db.employees.filter((e) => employedIn(e, prevMonth) && e.salary > 0).map((e) => toCheck(payForMonth(e, prevMonth, db.months[prevMonth])));
    return checkPayroll(rows.map(toCheck), before.length ? before : null);
  }, [rows, db.employees, db.months, prevMonth]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showCheck, setShowCheck] = useState(true);
  const missingSalary = db.employees.filter((e) => employedIn(e, month) && !(e.salary > 0));
  const totals = totalsOf(rows);
  const patch = (fn: (m: MonthData) => MonthData) => update((d) => ({ ...d, months: { ...d.months, [month]: fn({ ...emptyMonth(), ...d.months[month] }) } }));
  const normDays = rows[0]?.result.normDays ?? monthDays(monthRange(month).year, monthRange(month).month).filter((d) => d.off === "").length;

  const exportTable = () =>
    downloadXlsx(`maas-cedveli-${month}.xlsx`, ["Ad, soyad", "FİN", "Vəzifə", "Şöbə", "Gross maaş", "Norma (gün)", "İşlənmiş (gün)", "Hesablanıb (gross)", "Gəlir vergisi", "İşçi sığortası", "Net", "Digər tutulma", "Avans", "Ödənilir", "İşəgötürən payı", "İşəgötürənin xərci", "Müavinət (sığorta)"],
      [...rows.map((p) => [p.employee.name, p.employee.fin, p.employee.position, p.employee.department, p.gross, p.result.normDays, p.result.workedDays, p.result.gross, p.result.incomeTax, p.result.employeeSocial + p.result.employeeUnemployment + p.result.employeeMedical, p.result.net, p.result.otherDeductions.reduce((s, d) => s + d.applied, 0), p.result.advances, p.result.toPay, p.result.employerSocial + p.result.employerUnemployment + p.result.employerMedical, p.result.employerCost, p.result.benefitAmount]),
        ["CƏMİ", "", "", "", "", "", "", totals.gross, totals.incomeTax, totals.employeeInsurance, totals.net, totals.deductions, totals.advances, totals.toPay, totals.employerContributions, totals.employerCost, totals.benefits]],
      `Maaş ${month}`);
  const exportBank = () => {
    const pay = rows.filter((p) => p.result.toPay > 0 && !p.paid);
    const noIban = pay.filter((p) => !p.employee.iban.trim());
    const list = pay.filter((p) => p.employee.iban.trim());
    if (!list.length) return window.alert("Bank reyestri üçün IBAN-ı olan, hələ ödənilməmiş işçi yoxdur.");
    if (noIban.length && !window.confirm(`${noIban.length} işçinin IBAN-ı yoxdur və reyestrə düşməyəcək: ${noIban.map((p) => p.employee.name).join(", ")}. Davam edək?`)) return;
    downloadXlsx(`bank-reyestri-${month}.xlsx`, ["№", "Alıcının adı", "FİN", "Alıcının IBAN-ı", "Məbləğ", "Valyuta", "Təyinat"],
      list.map((p, i) => [i + 1, p.employee.name, p.employee.fin, p.employee.iban.replace(/\s/g, ""), p.result.toPay, "AZN", `${month} ayı üçün əmək haqqı`]), "Reyestr");
  };
  const printAll = () => {
    if (!rows.length) return;
    const pages = rows.map((p) => payslipHtml(slipOf(db, p, month)));
    const body = pages.map((h) => (/<body>([\s\S]*)<\/body>/.exec(h)?.[1] || "")).map((b) => `<div style="page-break-after:always">${b}</div>`).join("");
    const head = /<head>([\s\S]*?)<\/head>/.exec(pages[0])?.[1] || "";
    printHtml(`<!doctype html><html lang="az"><head>${head}</head><body>${body}</body></html>`);
  };

  return (
    <section className="panel">
      <div className="toolbar">
        <Field label="Ay"><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
        <span className="muted">Normada {normDays} iş günü</span>
        <span className="spacer" />
        <button type="button" className="secondary" disabled={!rows.length} onClick={exportTable}>Cədvəl (Excel)</button>
        <button type="button" className="secondary" disabled={!rows.length} onClick={exportBank}>Bank reyestri (Excel)</button>
        <button type="button" className="secondary" disabled={!rows.length} onClick={printAll}>Bütün vərəqələr (çap)</button>
      </div>
      {!db.employees.length && <p className="muted empty">Əvvəlcə «İşçilər» bölməsində işçiləri əlavə edin.</p>}
      {missingSalary.length > 0 && <p className="warn">Maaşı daxil edilməyib (hesablamaya düşmür): {missingSalary.map((e) => e.name).join(", ")}.</p>}
      {rows.length > 0 && (
        <div className="admin-table-wrap">
          <table className="admin-table list payroll">
            <thead>
              <tr><th>İşçi</th><th>Gün</th><th>Hesablanıb</th><th>Vergi və sığorta</th><th>Net</th><th>Tutulma + avans</th><th>Ödənilir</th><th>İşəgötürən xərci</th><th>Ödənilib</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const x = p.result;
                const ded = x.otherDeductions.reduce((s, d) => s + d.applied, 0);
                return (
                  <tr key={p.employee.id}>
                    <td><b>{p.employee.name}</b>{" "}<small className="muted">{p.employee.position}</small>
                      {x.notes.length > 0 && <small className="warn-text" title={x.notes.join("\n")}> ⚠ {x.notes.length}</small>}
                    </td>
                    <td>{x.workedDays}/{x.normDays}{x.paidLeaveDays + x.benefitDays + x.unpaidDays + x.downtimeDays > 0 && <small className="muted"> ({[x.paidLeaveDays && `${x.paidLeaveDays} məz.`, x.benefitDays && `${x.benefitDays} müav.`, x.unpaidDays && `${x.unpaidDays} ödənişsiz`, x.downtimeDays && `${x.downtimeDays} boşd.`].filter(Boolean).join(", ")})</small>}</td>
                    <td className="r">{num2(x.gross)}</td>
                    <td className="r">{num2(x.incomeTax + x.employeeSocial + x.employeeUnemployment + x.employeeMedical)}</td>
                    <td className="r">{num2(x.net)}</td>
                    <td className="r">{num2(ded + x.advances)}</td>
                    <td className="r strong">{num2(x.toPay)}{x.benefitAmount > 0 && <small className="muted"> + {num2(x.benefitAmount)} müavinət</small>}</td>
                    <td className="r">{num2(x.employerCost)}</td>
                    <td><input type="checkbox" checked={p.paid} aria-label={`${p.employee.name} ödənilib`} onChange={(e) => patch((m) => ({ ...m, paid: { ...m.paid, [p.employee.id]: e.target.checked } }))} /></td>
                    <td className="actions">
                      <button type="button" onClick={() => setAtt(p.employee)}>Davamiyyət</button>
                      <button type="button" onClick={() => setExtras(p.employee)}>Əlavələr</button>
                      <button type="button" onClick={() => printHtml(payslipHtml(slipOf(db, p, month)))}>Vərəqə</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="calc-strong">
                <td>CƏMİ ({rows.length} işçi)</td><td />
                <td className="r">{num2(totals.gross)}</td>
                <td className="r">{num2(totals.incomeTax + totals.employeeInsurance)}</td>
                <td className="r">{num2(totals.net)}</td>
                <td className="r">{num2(totals.deductions + totals.advances)}</td>
                <td className="r">{num2(totals.toPay)}</td>
                <td className="r">{num2(totals.employerCost)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {check.findings.length > 0 && (
        <div className={`warn${check.findings.some((f) => f.level === "error") ? " bad" : ""}`}>
          <b>Hesablamanın yoxlanması: {check.findings.filter((f) => f.level === "error").length} xəta, {check.findings.filter((f) => f.level === "warn").length} xəbərdarlıq, {check.findings.filter((f) => f.level === "info").length} məlumat</b>{" "}
          <button type="button" className="ghost" onClick={() => setShowCheck(!showCheck)}>{showCheck ? "Gizlət" : "Göstər"}</button>
          {showCheck && <ul>{check.findings.map((f, i) => <li key={i}>{f.level === "error" ? "⛔" : f.level === "warn" ? "⚠" : "ℹ"} <b>{f.name}:</b> {f.text}</li>)}</ul>}
          {check.totals.change !== null && <small>Cəmi gross əvvəlki aya görə {check.totals.change > 0 ? "+" : ""}{check.totals.change}% ({num2(check.totals.previousGross || 0)} → {num2(check.totals.gross)} AZN).</small>}
        </div>
      )}
      {rows.length > 0 && (
        <p className="muted fine-print">
          İşəgötürənin sığorta payları: {azn(totals.employerContributions)}. Gəlir vergisi {azn(totals.incomeTax)}, işçi sığortası {azn(totals.employeeInsurance)}.
          {rows.some((p) => p.estimatedAverage) && " Məzuniyyət və müavinət haqqı üçün orta maaş əvvəlki 12 aydan (12 ay yoxdursa, olan aylardan) hesablanır; keçmişdə maaş dəyişibsə «Əlavələr»də orta maaşı əl ilə yazın."}
          {totals.benefits > 0 && ` Sosial sığortanın ödədiyi müavinətlər (maaşa daxil deyil): ${azn(totals.benefits)}.`}
        </p>
      )}
      {att && <AttendanceModal employee={att} month={month} data={data} onClose={() => setAtt(null)} onSave={(marks) => { patch((m) => ({ ...m, marks: { ...m.marks, [att.id]: marks } })); setAtt(null); }} />}
      {extras && (
        <ExtrasModal
          employee={extras}
          month={month}
          data={data}
          onClose={() => setExtras(null)}
          onSave={({ inputs, advance, average }) => {
            patch((m) => ({ ...m, inputs: { ...m.inputs, [extras.id]: cleanInputs(inputs) }, advances: { ...m.advances, [extras.id]: advance }, average: { ...m.average, [extras.id]: average } }));
            setExtras(null);
          }}
        />
      )}
    </section>
  );
}
