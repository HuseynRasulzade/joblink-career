import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Calculators } from "./Calculators";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <header className="app-head">
      <h1>Əmək haqqı hesablayıcısı</h1>
      <p>Azərbaycan Əmək və Vergi Məcəlləsinə görə: maaş, məzuniyyət, ixtisar, müavinətlər, vergilər. İnternetsiz işləyir, heç bir məlumat göndərilmir.</p>
    </header>
    <main className="app-main">
      <Calculators />
    </main>
    <footer className="app-foot">Hesablamalar məlumat xarakterlidir. 2026-cı il dərəcələri.</footer>
  </StrictMode>,
);
