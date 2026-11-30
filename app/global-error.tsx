"use client";
import { useEffect, useState } from "react";

// Last-resort error screen (replaces the framework default). It reports the real error to the admin's error log, tries one automatic
// recovery (old service worker and caches removed, page reloaded once) and shows a short reason so a user can send it to support.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const [busy, setBusy] = useState(false);
  const message = String(error?.message || "").slice(0, 240);

  async function clearAndReload() {
    setBusy(true);
    try {
      const registrations = (await navigator.serviceWorker?.getRegistrations?.()) || [];
      await Promise.all(registrations.map((registration) => registration.unregister()));
      const keys = (await window.caches?.keys?.()) || [];
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    } catch {
      // Not available in this browser mode.
    }
    window.location.reload();
  }

  useEffect(() => {
    try {
      fetch("/api/joblink/client-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: `global: ${message || "unknown"}${error?.digest ? ` [${error.digest}]` : ""} | ${navigator.userAgent.slice(0, 110)}`, where: window.location.pathname }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Reporting is best effort.
    }
    // One automatic recovery per tab: stale service worker or cache from an older version.
    try {
      if (!sessionStorage.getItem("jm-recovered")) {
        sessionStorage.setItem("jm-recovered", "1");
        void clearAndReload();
      }
    } catch {
      // Storage may be blocked (private mode); the button below still works.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <html lang="az">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, sans-serif", background: "#1a0a07", color: "#f6e5d6" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <div style={{ maxWidth: 420 }}>
            <h1 style={{ margin: "0 0 10px", fontSize: 26 }}>Səhifə yüklənmədi</h1>
            <p style={{ margin: "0 0 18px", lineHeight: 1.5, color: "#d8bfb0" }}>
              Yenidən cəhd edin. Düymə köhnə keşi təmizləyib səhifəni yeniləyir. Davam edərsə, aşağıdakı mətni bizə göndərin.
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="button" onClick={() => void clearAndReload()} disabled={busy} style={{ border: 0, borderRadius: 999, padding: "12px 20px", fontWeight: 700, background: "#e0551e", color: "#fff", fontSize: 16 }}>
                {busy ? "Yenilənir..." : "Təmizlə və yenilə"}
              </button>
              <a href="/" style={{ borderRadius: 999, padding: "12px 20px", fontWeight: 700, border: "1px solid rgba(255,255,255,.28)", color: "#f6e5d6", textDecoration: "none", fontSize: 16 }}>Ana səhifə</a>
            </div>
            {message && (
              <p style={{ margin: "18px 0 0", padding: 12, borderRadius: 10, background: "rgba(255,255,255,.07)", fontSize: 13, color: "#d8bfb0", wordBreak: "break-word" }}>
                Texniki məlumat: {message}
              </p>
            )}
          </div>
        </main>
      </body>
    </html>
  );
}
