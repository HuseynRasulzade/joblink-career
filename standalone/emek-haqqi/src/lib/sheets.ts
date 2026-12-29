// Excel templates and their import: every kind has a template with example rows, a parser that checks each row
// and says what is wrong, and an apply step. Nothing is written before the user has seen the preview.
import { ATTENDANCE_CODES } from "./calendar-az.ts";
import { markLeave } from "./hr-effects.ts";
import { planLeave } from "./leave-schedule.ts";
import { emptyMonth, newEmployee, type Db, type Employee } from "./model.ts";
import { cleanInputs } from "./payroll-calc.ts";
import { cellDate, cellNumber } from "./xlsx-read.ts";

export type SheetKind = "employees" | "structure" | "staff" | "attendance" | "leaveplan" | "shifts" | "payroll" | "calendar";
type Col = { key: string; header: string; required?: boolean };
type Spec = { label: string; file: string; note: string; cols: Col[]; example: string[][]; monthly?: boolean };

export const SHEETS: Record<SheetKind, Spec> = {
  employees: {
    label: "İşçilər", file: "sablon-iscilar.xlsx", note: "FİN (yoxdursa ad) eyni olan işçi yenilənir, yoxdursa əlavə olunur.",
    cols: [{ key: "name", header: "Ad soyad", required: true }, { key: "fin", header: "FİN" }, { key: "position", header: "Vəzifə" }, { key: "department", header: "Departament" }, { key: "section", header: "Şöbə" },
      { key: "startDate", header: "İşə qəbul tarixi", required: true }, { key: "salary", header: "Maaş", required: true }, { key: "type", header: "Maaş növü (gross/net)" }, { key: "sector", header: "Sektor (özəl/dövlət)" }, { key: "iban", header: "IBAN" },
      { key: "birthDate", header: "Doğum tarixi" }, { key: "phone", header: "Telefon" }, { key: "address", header: "Ünvan" }, { key: "weekHours", header: "İş həftəsi (saat)" }],
    example: [["Əliyev Əli Əli oğlu", "AB12345", "Mühasib", "Maliyyə", "", "15.03.2024", "1500", "gross", "özəl", "AZ21NABZ00000000137010001944", "20.05.1990", "+994501234567", "Bakı", "40"]],
  },
  structure: { label: "Struktur (departament və şöbələr)", file: "sablon-struktur.xlsx", note: "Eyni departament bir neçə sətirdə təkrarlana bilər (hər şöbə ayrı sətir).", cols: [{ key: "department", header: "Departament", required: true }, { key: "section", header: "Şöbə" }, { key: "position", header: "Vəzifə" }], example: [["Satış", "Mağaza 1", "Satıcı"], ["Maliyyə", "", "Mühasib"]] },
  staff: {
    label: "Ştat cədvəli", file: "sablon-stat.xlsx", note: "Hər sətir bir ştat vahididir.",
    cols: [{ key: "department", header: "Departament", required: true }, { key: "section", header: "Şöbə" }, { key: "position", header: "Vəzifə", required: true }, { key: "level", header: "Səviyyə" }, { key: "planned", header: "Ştat sayı", required: true },
      { key: "rate", header: "Dərəcə (1, 0.75, 0.5, 0.25)" }, { key: "min", header: "Maaş min" }, { key: "max", header: "Maaş max" }, { key: "start", header: "Açılış ayı (YYYY-AA)" }, { key: "end", header: "Bağlanma ayı (YYYY-AA)" }],
    example: [["Satış", "Mağaza 1", "Satıcı", "Orta", "3", "1", "800", "1200", "", ""]],
  },
  attendance: {
    label: "Davamiyyət (məzuniyyət, xəstəlik və s.)", file: "sablon-davamiyyet.xlsx", note: "Səbəb: «Əmək məzuniyyəti», «Xəstəlik», «Ezamiyyət» kimi adı və ya ƏM, XS, EZ kodu. İstirahət və bayram günləri işarələnmir.",
    cols: [{ key: "who", header: "Ad soyad və ya FİN", required: true }, { key: "from", header: "Başlama", required: true }, { key: "to", header: "Bitmə", required: true }, { key: "reason", header: "Səbəb", required: true }],
    example: [["AB12345", "02.03.2026", "06.03.2026", "Əmək məzuniyyəti"], ["Məmmədova Leyla", "10.03.2026", "12.03.2026", "Xəstəlik"]],
  },
  leaveplan: { label: "Məzuniyyət qrafiki", file: "sablon-mezuniyyet-qrafiki.xlsx", note: "Gün sayı iş günü ilə verilir, bayramlar sayılmır. Status: təklif / təsdiq.", cols: [{ key: "who", header: "Ad soyad və ya FİN", required: true }, { key: "from", header: "Başlama", required: true }, { key: "days", header: "İş günü sayı", required: true }, { key: "status", header: "Status" }], example: [["AB12345", "06.07.2026", "14", "təklif"]] },
  shifts: { label: "Növbələr", file: "sablon-novbeler.xlsx", note: "Növbə adı «Növbə cədvəli»ndəki adla eyni olmalıdır. Boş buraxsanız həmin günlər təmizlənir.", cols: [{ key: "who", header: "Ad soyad və ya FİN", required: true }, { key: "from", header: "Başlama", required: true }, { key: "to", header: "Bitmə", required: true }, { key: "shift", header: "Növbə adı" }], example: [["AB12345", "01.03.2026", "07.03.2026", "Gündüz"]] },
  payroll: {
    label: "Maaş əlavələri (seçilmiş ay)", file: "sablon-maas-elaveleri.xlsx", note: "Seçilmiş ayın «Əlavələr»inə yazılır. Boş xana toxunulmaz qalır.", monthly: true,
    cols: [{ key: "who", header: "Ad soyad və ya FİN", required: true }, { key: "bonus", header: "Mükafat" }, { key: "allowance", header: "Əlavə ödəniş" }, { key: "overtime", header: "Artıq iş (saat)" }, { key: "rest", header: "İstirahət günü işi (saat)" }, { key: "night", header: "Gecə işi (saat)" }, { key: "advance", header: "Avans" }, { key: "dedLabel", header: "Tutulmanın səbəbi" }, { key: "dedAmount", header: "Tutulma məbləği" }],
    example: [["AB12345", "100", "", "4", "", "", "200", "Borc", "50"]],
  },
  calendar: { label: "Şirkətin qeyri-iş / iş günləri", file: "sablon-teqvim.xlsx", note: "Növ: qeyri-iş, iş günü və ya qısaldılmış.", cols: [{ key: "day", header: "Tarix", required: true }, { key: "kind", header: "Növ (qeyri-iş / iş günü / qısaldılmış)", required: true }, { key: "label", header: "Ad" }], example: [["31.12.2026", "qeyri-iş", "Korporativ istirahət"]] },
};

const norm = (s: string) => (s || "").toLocaleLowerCase("az").replace(/\([^)]*\)/g, "").replace(/[^a-z0-9əıöüçşğ]/g, "");
export const templateRows = (kind: SheetKind) => ({ headers: SHEETS[kind].cols.map((c) => c.header), rows: SHEETS[kind].example });

export type Parsed = { items: Record<string, unknown>[]; issues: string[]; head: string[]; body: string[][] };

const find = (db: Db, who: string): Employee | undefined => {
  const q = who.trim().toLocaleLowerCase("az");
  if (!q) return undefined;
  return db.employees.find((e) => e.fin && e.fin.toLocaleLowerCase("az") === q) || db.employees.find((e) => e.name.toLocaleLowerCase("az") === q);
};
const codeOf = (reason: string) => {
  const q = norm(reason);
  return ATTENDANCE_CODES.find((c) => norm(c.id) === q || norm(c.short) === q || norm(c.label) === q) || ATTENDANCE_CODES.find((c) => q.length > 3 && norm(c.label).startsWith(q));
};

export function parseSheet(kind: SheetKind, rows: string[][], db: Db): Parsed {
  const spec = SHEETS[kind];
  const issues: string[] = [];
  if (!rows.length) return { items: [], issues: ["Fayl boşdur."], head: [], body: [] };
  const headers = rows[0].map(norm);
  const at = new Map<string, number>();
  for (const c of spec.cols) {
    const i = headers.indexOf(norm(c.header));
    if (i >= 0) at.set(c.key, i);
  }
  const missing = spec.cols.filter((c) => c.required && !at.has(c.key));
  if (missing.length) return { items: [], issues: [`Başlıq sətrində bu sütunlar tapılmadı: ${missing.map((c) => c.header).join(", ")}. Şablonu yükləyib ondan istifadə edin.`], head: [], body: [] };
  const val = (r: string[], key: string) => (at.has(key) ? (r[at.get(key)!] || "").trim() : "");
  const items: Record<string, unknown>[] = [];
  const body: string[][] = [];
  const seenNames = new Set<string>();
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const bad = (t: string) => void issues.push(`Sətir ${line}: ${t}`);
    const date = (key: string, label: string) => { const v = val(r, key); const d = cellDate(v); if (v && !d) bad(`${label} düzgün deyil («${v}»; 15.03.2024 formatında yazın).`); return d; };
    if (!r.some((v) => v)) return;
    if (kind === "employees") {
      const name = val(r, "name");
      const start = date("startDate", "İşə qəbul tarixi");
      const salary = cellNumber(val(r, "salary"));
      if (!name) return bad("ad yoxdur.");
      if (!start) return val(r, "startDate") ? undefined : bad(`«${name}»: işə qəbul tarixi yoxdur.`);
      if (!(salary > 0)) return bad(`«${name}»: maaş düzgün deyil.`);
      const iban = val(r, "iban").replace(/\s/g, "").toUpperCase();
      if (iban && !/^AZ\d{2}[A-Z0-9]{24}$/.test(iban)) return bad(`«${name}»: IBAN düzgün deyil.`);
      const wh = cellNumber(val(r, "weekHours"));
      const key = (val(r, "fin") || name).toLocaleLowerCase("az");
      if (seenNames.has(key)) bad(`«${name}» faylda təkrar var (sonuncu sətir qüvvədə qalır).`);
      seenNames.add(key);
      items.push({ name, fin: val(r, "fin").toUpperCase(), position: val(r, "position"), department: val(r, "department"), section: val(r, "section"), startDate: start, salary, salaryType: /net/i.test(val(r, "type")) ? "net" : "gross", sector: /dövlət|dovlet|neft|public/i.test(val(r, "sector")) ? "public" : "private", iban, birthDate: date("birthDate", "Doğum tarixi"), phone: val(r, "phone"), address: val(r, "address"), weekHours: [24, 36, 40].includes(wh) ? wh : 40 });
      body.push([name, val(r, "fin"), val(r, "position"), val(r, "department"), start, String(salary)]);
    } else if (kind === "structure") {
      const department = val(r, "department");
      if (!department) return bad("departament yoxdur.");
      items.push({ department, section: val(r, "section"), position: val(r, "position") });
      body.push([department, val(r, "section"), val(r, "position")]);
    } else if (kind === "staff") {
      const planned = Math.round(cellNumber(val(r, "planned")));
      const rate = val(r, "rate") ? cellNumber(val(r, "rate")) : 1;
      const min = val(r, "min") ? cellNumber(val(r, "min")) : 0;
      const max = val(r, "max") ? cellNumber(val(r, "max")) : 0;
      if (!val(r, "department") || !val(r, "position")) return bad("departament və vəzifə lazımdır.");
      if (!(planned >= 1)) return bad(`«${val(r, "position")}»: ştat sayı düzgün deyil.`);
      if (![1, 0.75, 0.5, 0.25].includes(rate)) return bad(`«${val(r, "position")}»: dərəcə 1, 0.75, 0.5 və ya 0.25 olmalıdır.`);
      if (!(min >= 0) || !(max >= 0) || (max && max < min)) return bad(`«${val(r, "position")}»: maaş vilkəsi düzgün deyil.`);
      const month = (k: string) => { const v = val(r, k); if (v && !/^\d{4}-\d{2}$/.test(v)) bad(`ay «${v}» YYYY-AA formatında olmalıdır.`); return /^\d{4}-\d{2}$/.test(v) ? v : ""; };
      items.push({ department: val(r, "department"), section: val(r, "section"), position: val(r, "position"), level: val(r, "level"), planned, rate, salaryMin: min, salaryMax: max, startMonth: month("start"), endMonth: month("end") });
      body.push([val(r, "department"), val(r, "section"), val(r, "position"), String(planned), String(rate), `${min || ""}${max ? ` – ${max}` : ""}`]);
    } else if (kind === "attendance" || kind === "shifts") {
      const e = find(db, val(r, "who"));
      const from = date("from", "Başlama");
      const to = date("to", "Bitmə");
      if (!e) return bad(`«${val(r, "who")}» işçisi tapılmadı.`);
      if (!from || !to) return val(r, "from") && val(r, "to") ? undefined : bad("tarix yoxdur.");
      if (to < from) return bad("bitmə tarixi başlanğıcdan əvvəldir.");
      if (kind === "attendance") {
        const code = codeOf(val(r, "reason"));
        if (!code) return bad(`«${val(r, "reason")}» səbəbi tanınmadı.`);
        items.push({ employeeId: e.id, from, to, code: code.id });
        body.push([e.name, from, to, code.label]);
      } else {
        const name = val(r, "shift");
        const t = name ? db.shifts.templates.find((x) => norm(x.name) === norm(name)) : null;
        if (name && !t) return bad(`«${name}» növbəsi «Növbə cədvəli»ndə yoxdur.`);
        items.push({ employeeId: e.id, from, to, template: t?.id || "" });
        body.push([e.name, from, to, t?.name || "(təmizlə)"]);
      }
    } else if (kind === "leaveplan") {
      const e = find(db, val(r, "who"));
      const from = date("from", "Başlama");
      const days = Math.round(cellNumber(val(r, "days")));
      if (!e) return bad(`«${val(r, "who")}» işçisi tapılmadı.`);
      if (!from || !(days >= 1)) return from || val(r, "from") ? (days >= 1 ? undefined : bad("gün sayı düzgün deyil.")) : bad("başlama tarixi və gün sayı lazımdır.");
      const p = planLeave(from, days);
      if (!p) return bad("məzuniyyət hesablana bilmədi.");
      items.push({ employeeId: e.id, start: p.start, end: p.end, days: p.days, status: /təsdiq|approv/i.test(val(r, "status")) ? "approved" : "proposed" });
      body.push([e.name, p.start, p.end, String(p.days)]);
    } else if (kind === "payroll") {
      const e = find(db, val(r, "who"));
      if (!e) return bad(`«${val(r, "who")}» işçisi tapılmadı.`);
      const nums: Record<string, number | null> = {};
      for (const k of ["bonus", "allowance", "overtime", "rest", "night", "advance", "dedAmount"]) {
        const v = val(r, k);
        nums[k] = v ? cellNumber(v) : null;
        if (v && !(nums[k]! >= 0)) return bad(`«${e.name}»: ${k} düzgün deyil.`);
      }
      items.push({ employeeId: e.id, ...nums, dedLabel: val(r, "dedLabel") });
      body.push([e.name, ...["bonus", "allowance", "overtime", "rest", "night", "advance"].map((k) => (nums[k] === null ? "" : String(nums[k])))]);
    } else if (kind === "calendar") {
      const day = date("day", "Tarix");
      const k = norm(val(r, "kind"));
      const type = /^(qeyri|off|istirah|bayram)/.test(k) ? "off" : /^(is|work)/.test(k) ? "work" : /^(qisa|short)/.test(k) ? "short" : "";
      if (!day) return val(r, "day") ? undefined : bad("tarix yoxdur.");
      if (!type) return bad(`növ «${val(r, "kind")}» tanınmadı.`);
      items.push({ day, kind: type, label: val(r, "label") });
      body.push([day, type === "off" ? "qeyri-iş" : type === "work" ? "iş günü" : "qısaldılmış", val(r, "label")]);
    }
  });
  const heads: Record<SheetKind, string[]> = {
    employees: ["Ad soyad", "FİN", "Vəzifə", "Departament", "Qəbul", "Maaş"], structure: ["Departament", "Şöbə", "Vəzifə"], staff: ["Departament", "Şöbə", "Vəzifə", "Say", "Dərəcə", "Maaş"],
    attendance: ["İşçi", "Başlama", "Bitmə", "Səbəb"], leaveplan: ["İşçi", "Başlama", "Bitmə", "İş günü"], shifts: ["İşçi", "Başlama", "Bitmə", "Növbə"], payroll: ["İşçi", "Mükafat", "Əlavə", "Artıq", "İst. günü", "Gecə", "Avans"], calendar: ["Tarix", "Növ", "Ad"],
  };
  if (kind === "structure" || kind === "calendar" || kind === "staff" || kind === "employees" || kind === "attendance" || kind === "leaveplan" || kind === "shifts" || kind === "payroll") return { items, issues, head: heads[kind], body };
  return { items, issues, head: [], body };
}

export function applySheet(kind: SheetKind, items: Record<string, unknown>[], db: Db, month: string): { db: Db; note: string } {
  const s = (v: unknown) => String(v ?? "");
  if (kind === "employees") {
    let added = 0, updated = 0;
    let employees = [...db.employees];
    for (const it of items) {
      const idx = employees.findIndex((e) => (it.fin && e.fin && e.fin.toLocaleLowerCase("az") === s(it.fin).toLocaleLowerCase("az")) || (!it.fin && e.name.toLocaleLowerCase("az") === s(it.name).toLocaleLowerCase("az")));
      const patch: Partial<Employee> = { name: s(it.name), fin: s(it.fin), position: s(it.position), department: s(it.department), section: s(it.section), startDate: s(it.startDate), salary: Number(it.salary), salaryType: it.salaryType === "net" ? "net" : "gross", sector: it.sector === "public" ? "public" : "private", iban: s(it.iban), birthDate: s(it.birthDate), phone: s(it.phone), address: s(it.address), weekHours: Number(it.weekHours) || 40 };
      if (idx >= 0) { employees[idx] = { ...employees[idx], ...patch, fin: patch.fin || employees[idx].fin, iban: patch.iban || employees[idx].iban, birthDate: patch.birthDate || employees[idx].birthDate }; updated += 1; }
      else { employees = [...employees, { ...newEmployee(), ...patch }]; added += 1; }
    }
    return { db: { ...db, employees }, note: `${added} işçi əlavə olundu, ${updated} işçi yeniləndi.` };
  }
  if (kind === "structure") {
    const departments = db.structure.departments.map((d) => ({ ...d, sections: [...d.sections] }));
    const positions = [...db.structure.positions];
    for (const it of items) {
      let d = departments.find((x) => x.name === it.department);
      if (!d) { d = { name: s(it.department), sections: [] }; departments.push(d); }
      if (it.section && !d.sections.includes(s(it.section))) d.sections.push(s(it.section));
      if (it.position && !positions.includes(s(it.position))) positions.push(s(it.position));
    }
    return { db: { ...db, structure: { departments, positions } }, note: `Struktur yeniləndi: ${departments.length} departament, ${positions.length} vəzifə.` };
  }
  if (kind === "staff") {
    const added = items.map((it) => ({ id: crypto.randomUUID(), department: s(it.department), section: s(it.section), position: s(it.position), level: s(it.level), planned: Number(it.planned), rate: Number(it.rate), salaryMin: Number(it.salaryMin), salaryMax: Number(it.salaryMax), startMonth: s(it.startMonth), endMonth: s(it.endMonth) }));
    return { db: { ...db, staffPlan: [...db.staffPlan, ...added] }, note: `${added.length} ştat vahidi əlavə olundu.` };
  }
  if (kind === "attendance") {
    let cur = db, marked = 0;
    for (const it of items) { const r = markLeave(cur, s(it.employeeId), s(it.from), s(it.to), s(it.code)); cur = r.db; marked += r.marked; }
    return { db: cur, note: `${marked} iş günü davamiyyətdə işarələndi.` };
  }
  if (kind === "leaveplan") return { db: { ...db, leavePlan: [...db.leavePlan, ...items.map((it) => ({ id: crypto.randomUUID(), employeeId: s(it.employeeId), start: s(it.start), end: s(it.end), days: Number(it.days), status: s(it.status) }))] }, note: `${items.length} məzuniyyət qrafikə əlavə olundu.` };
  if (kind === "shifts") {
    const days = { ...db.shifts.days };
    for (const it of items) {
      const mine = { ...(days[s(it.employeeId)] || {}) };
      for (let t = Date.parse(`${it.from}T00:00:00Z`); t <= Date.parse(`${it.to}T00:00:00Z`); t += 86_400_000) {
        const d = new Date(t).toISOString().slice(0, 10);
        if (it.template) mine[d] = s(it.template); else delete mine[d];
      }
      days[s(it.employeeId)] = mine;
    }
    return { db: { ...db, shifts: { ...db.shifts, days } }, note: `${items.length} sətir növbə cədvəlinə yazıldı.` };
  }
  if (kind === "payroll") {
    const m = { ...emptyMonth(), ...db.months[month] };
    const inputs = { ...m.inputs };
    const advances = { ...m.advances };
    for (const it of items) {
      const id = s(it.employeeId);
      const cur = cleanInputs(inputs[id] || {});
      const pick = (k: string, d: number) => (it[k] === null || it[k] === undefined ? d : Number(it[k]));
      const deductions = Number(it.dedAmount) > 0 ? [...cur.deductions, { label: s(it.dedLabel) || "Tutulma", amount: Number(it.dedAmount), kind: "general" as const }] : cur.deductions;
      inputs[id] = cleanInputs({ ...cur, bonus: pick("bonus", cur.bonus), allowance: pick("allowance", cur.allowance), overtimeHours: pick("overtime", cur.overtimeHours), restDayHours: pick("rest", cur.restDayHours), nightHours: pick("night", cur.nightHours), deductions });
      if (it.advance !== null && it.advance !== undefined) advances[id] = Number(it.advance);
    }
    return { db: { ...db, months: { ...db.months, [month]: { ...m, inputs, advances } } }, note: `${items.length} işçinin ${month} ayı əlavələri yazıldı.` };
  }
  const own = new Map(db.calendar.map((c) => [c.day, c]));
  for (const it of items) own.set(s(it.day), { day: s(it.day), kind: it.kind as "off" | "work" | "short", label: s(it.label) });
  return { db: { ...db, calendar: [...own.values()].sort((a, b) => a.day.localeCompare(b.day)) }, note: `${items.length} gün şirkət təqvimində qeyd olundu.` };
}
