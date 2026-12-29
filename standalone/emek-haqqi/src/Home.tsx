import { useMemo } from "react";
import { homeItems } from "./lib/home-items";
import type { Db } from "./lib/model";

export function Home({ db, go }: { db: Db; go: (tab: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const items = useMemo(() => homeItems(db, today), [db, today]);
  const active = db.employees.filter((e) => e.status === "active");
  const tile = (label: string, value: string | number) => <div className="tile"><b>{value}</b><span>{label}</span></div>;
  return (
    <section className="panel">
      <div className="tiles">
        {tile("işləyən", active.length)}
        {tile("işdən çıxıb", db.employees.length - active.length)}
        {tile("əmr", db.orders.length)}
        {tile("planlı məzuniyyət", db.leavePlan.filter((x) => x.end >= today && x.status !== "rejected").length)}
      </div>
      <h3>Diqqət tələb edənlər</h3>
      {!items.length ? <p className="muted empty">{db.employees.length ? "Hər şey qaydasındadır." : "Başlamaq üçün «Ayarlar»da şirkət məlumatını, sonra «İşçilər»də işçiləri əlavə edin."}</p> : (
        <ul className="todo">
          {items.map((i, k) => (
            <li key={k} className={i.tone}>
              <span>{i.text}</span>
              {i.go && <button type="button" className="secondary" onClick={() => go(i.go!)}>Aç</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
