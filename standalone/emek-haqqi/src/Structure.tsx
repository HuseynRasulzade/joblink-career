import { useState } from "react";
import type { Db } from "./lib/model";

export function Structure({ db, update }: { db: Db; update: (fn: (d: Db) => Db) => void }) {
  const [dep, setDep] = useState("");
  const [pos, setPos] = useState("");
  const [sec, setSec] = useState<Record<string, string>>({});
  const st = db.structure;
  const headcount = (name: string) => db.employees.filter((e) => e.status === "active" && e.department === name).length;
  const setSt = (fn: (s: Db["structure"]) => Db["structure"]) => update((d) => ({ ...d, structure: fn(d.structure) }));
  const addDep = () => {
    const name = dep.trim();
    if (!name || st.departments.some((d) => d.name === name)) return;
    setSt((s) => ({ ...s, departments: [...s.departments, { name, sections: [] }] }));
    setDep("");
  };
  const addPos = () => {
    const name = pos.trim();
    if (!name || st.positions.includes(name)) return;
    setSt((s) => ({ ...s, positions: [...s.positions, name] }));
    setPos("");
  };
  // Names already used on employee cards but not in the lists yet.
  const usedDeps = [...new Set(db.employees.map((e) => e.department).filter((n) => n && !st.departments.some((d) => d.name === n)))];
  const usedPos = [...new Set(db.employees.map((e) => e.position).filter((n) => n && !st.positions.includes(n)))];
  return (
    <section className="panel">
      <div className="two-col">
        <div>
          <h3>Departamentlər və şöbələr</h3>
          <div className="toolbar"><input placeholder="Yeni departament" value={dep} onChange={(e) => setDep(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addDep()} /><button type="button" className="primary" onClick={addDep}>Əlavə et</button></div>
          {usedDeps.length > 0 && <p className="muted fine-print">Kartlarda olub siyahıda olmayan: {usedDeps.map((n) => <button key={n} type="button" className="chip" onClick={() => setSt((s) => ({ ...s, departments: [...s.departments, { name: n, sections: [] }] }))}>+ {n}</button>)}</p>}
          {!st.departments.length && <p className="muted">Hələ departament yoxdur.</p>}
          {st.departments.map((d) => (
            <div className="struct-card" key={d.name}>
              <div className="struct-head"><b>{d.name}</b><small className="muted"> {headcount(d.name)} işçi</small><span className="spacer" />
                <button type="button" className="danger" onClick={() => (headcount(d.name) === 0 || window.confirm(`${d.name} departamentində ${headcount(d.name)} işçi var; siyahıdan silinsə də kartlarda qalacaq. Silək?`)) && setSt((s) => ({ ...s, departments: s.departments.filter((x) => x.name !== d.name) }))}>Sil</button></div>
              <div className="chips">
                {d.sections.map((x) => <span className="chip" key={x}>{x} <button type="button" aria-label={`${x} sil`} onClick={() => setSt((s) => ({ ...s, departments: s.departments.map((y) => (y.name === d.name ? { ...y, sections: y.sections.filter((z) => z !== x) } : y)) }))}>✕</button></span>)}
                <input className="mini" placeholder="+ şöbə" value={sec[d.name] || ""} onChange={(e) => setSec({ ...sec, [d.name]: e.target.value })}
                  onKeyDown={(e) => { const name = (sec[d.name] || "").trim(); if (e.key === "Enter" && name && !d.sections.includes(name)) { setSt((s) => ({ ...s, departments: s.departments.map((y) => (y.name === d.name ? { ...y, sections: [...y.sections, name] } : y)) })); setSec({ ...sec, [d.name]: "" }); } }} />
              </div>
            </div>
          ))}
        </div>
        <div>
          <h3>Vəzifələr</h3>
          <div className="toolbar"><input placeholder="Yeni vəzifə" value={pos} onChange={(e) => setPos(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addPos()} /><button type="button" className="primary" onClick={addPos}>Əlavə et</button></div>
          {usedPos.length > 0 && <p className="muted fine-print">Kartlarda olub siyahıda olmayan: {usedPos.map((n) => <button key={n} type="button" className="chip" onClick={() => setSt((s) => ({ ...s, positions: [...s.positions, n] }))}>+ {n}</button>)}</p>}
          <div className="chips">
            {st.positions.map((p) => <span className="chip" key={p}>{p} <small className="muted">{db.employees.filter((e) => e.status === "active" && e.position === p).length}</small> <button type="button" aria-label={`${p} sil`} onClick={() => setSt((s) => ({ ...s, positions: s.positions.filter((x) => x !== p) }))}>✕</button></span>)}
            {!st.positions.length && <p className="muted">Hələ vəzifə yoxdur.</p>}
          </div>
        </div>
      </div>
      <p className="muted fine-print">Bu siyahılar işçi kartında və əmrlərdə seçim kimi çıxır. Boş saxlasanız, adları əl ilə də yaza bilərsiniz.</p>
    </section>
  );
}
