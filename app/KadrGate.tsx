"use client";
import { CalendarCheck, ClipboardList, FileText, Users, Wallet, Workflow } from "lucide-react";
import BrandMark from "./BrandMark";
import "./kadr-gate.css";

// The first screen of the stand-alone Kadr site (NEXT_PUBLIC_KADR_APP=1): what the program does, sign-in and registration of a company.
const FEATURES = [
  { icon: Users, title: "İşçilər və kartlar", text: "İşçi reyestri, şəxsi məlumatlar, sənəd müddətləri və işçi kartı bir yerdə." },
  { icon: FileText, title: "Kadr əmrləri", text: "Qəbul, köçürmə, məzuniyyət və xitam əmrləri: hazır mətn, çap və reyestr." },
  { icon: Wallet, title: "Əmək haqqı", text: "Gross/net, vergi və sığorta, avans, haqq-hesab vərəqəsi və bank siyahısı." },
  { icon: CalendarCheck, title: "Davamiyyət və tabel", text: "İstehsalat təqvimi, növbə cədvəli, tabel və məzuniyyət qrafiki." },
  { icon: ClipboardList, title: "Plan və ştat", text: "Ştat cədvəli, plan-fakt və filiallar üzrə işçi sayı." },
  { icon: Workflow, title: "Təsdiq və hesabatlar", text: "Əmrlərin təsdiqi, rollar və hazır kadr hesabatları." },
];

export default function KadrGate({ onAuth }: { onAuth: (want: "login" | "register") => void }) {
  return (
    <div className="kadr-gate">
      <header className="kadr-gate-bar">
        <span className="kadr-gate-brand"><BrandMark />kadr</span>
        <span className="kadr-gate-actions">
          <button type="button" className="secondary" onClick={() => onAuth("login")}>Daxil ol</button>
          <button type="button" className="primary" onClick={() => onAuth("register")}>Qeydiyyat</button>
        </span>
      </header>
      <section className="kadr-gate-hero">
        <p className="kadr-gate-kicker">KADR VƏ ƏMƏK HAQQI</p>
        <h1>Kadr işlərinizi bir yerdən idarə edin.</h1>
        <p className="kadr-gate-lead">İşçilər, əmrlər, əmək haqqı, davamiyyət və hesabatlar. Azərbaycan əmək qanunvericiliyinə uyğun hesablamalar.</p>
        <div className="kadr-gate-cta">
          <button type="button" className="primary" onClick={() => onAuth("register")}>Şirkət hesabı aç</button>
          <button type="button" className="secondary" onClick={() => onAuth("login")}>Hesabım var</button>
        </div>
      </section>
      <section className="kadr-gate-grid" aria-label="İmkanlar">
        {FEATURES.map((f) => (
          <article key={f.title}>
            <f.icon size={22} />
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </article>
        ))}
      </section>
      <footer className="kadr-gate-foot">© Kadr · DİGİLABS MMC · info@digilabs.az</footer>
    </div>
  );
}
