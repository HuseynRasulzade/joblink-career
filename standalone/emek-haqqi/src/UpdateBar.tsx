import { useEffect, useState } from "react";

type Api = {
  info(): Promise<{ shell: string; content: string; url: string; defaultUrl: string }>;
  check(): Promise<{ available: boolean; version?: string; notes?: string; error?: string }>;
  install(): Promise<{ ok: boolean; version?: string; error?: string }>;
  fromFile(): Promise<{ ok: boolean; version?: string; error?: string }>;
  setUrl(url: string): Promise<{ ok: boolean; error?: string }>;
};
declare global {
  interface Window { appUpdate?: Api }
}

// The banner at the top: a new version was found (checked once at start), one click installs it.
export function UpdateBar() {
  const [found, setFound] = useState<{ version: string; notes: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const api = window.appUpdate;
    if (!api) return;
    const t = window.setTimeout(() => api.check().then((r) => r.available && r.version && setFound({ version: r.version, notes: r.notes || "" })).catch(() => undefined), 2500);
    return () => window.clearTimeout(t);
  }, []);
  if (!found) return null;
  return (
    <div className="update-bar" role="status">
      <span>Yeni versiya <b>{found.version}</b> var.{found.notes ? ` ${found.notes}` : ""} Məlumatlarınız saxlanılır.</span>
      <button type="button" className="primary" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await window.appUpdate!.install();
        setBusy(false);
        if (!r.ok) setError(r.error || "Yenilənmədi.");
      }}>{busy ? "Yenilənir…" : "İndi yenilə"}</button>
      <button type="button" className="ghost" onClick={() => setFound(null)}>Sonra</button>
      {error && <span className="warn-text"> {error}</span>}
    </div>
  );
}

// The «Ayarlar» part: versions, a manual check, an update file chosen by hand and the address of the updates.
export function UpdateSettings() {
  const api = window.appUpdate;
  const [info, setInfo] = useState<{ shell: string; content: string; url: string; defaultUrl: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [url, setUrl] = useState("");
  useEffect(() => {
    api?.info().then((i) => { setInfo(i); setUrl(i.url); }).catch(() => undefined);
  }, [api]);
  if (!api || !info) return <p className="muted fine-print">Yenilənmə yalnız masaüstü proqramda işləyir.</p>;
  return (
    <>
      <h3>Proqramın versiyası</h3>
      <p>Quraşdırılmış proqram: <b>{info.shell}</b> · işləyən versiya: <b>{info.content}</b></p>
      <div className="toolbar">
        <button type="button" className="primary" onClick={async () => {
          setMsg("Yoxlanılır…");
          const r = await api.check();
          if (r.error) return setMsg(r.error);
          if (!r.available) return setMsg("Ən son versiyadan istifadə edirsiniz.");
          if (!window.confirm(`Yeni versiya ${r.version} tapıldı. Yüklənib quraşdırılsın? Məlumatlarınıza toxunulmur.`)) return setMsg(`Yeni versiya ${r.version} var.`);
          setMsg("Yüklənir…");
          const done = await api.install();
          setMsg(done.ok ? "Yeniləndi." : done.error || "Yenilənmədi.");
        }}>Yeniliyi yoxla</button>
        <button type="button" className="secondary" onClick={async () => { const r = await api.fromFile(); if (r.error) setMsg(r.error); }}>Yenilik faylını seç…</button>
        <span className="muted">{msg}</span>
      </div>
      <details>
        <summary className="muted fine-print">Yenilik ünvanı</summary>
        <div className="toolbar">
          <input className="search" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button type="button" className="secondary" onClick={async () => { const r = await api.setUrl(url); setMsg(r.ok ? "Ünvan saxlanıldı." : r.error || ""); }}>Saxla</button>
          <button type="button" className="ghost" onClick={() => setUrl(info.defaultUrl)}>Standart</button>
        </div>
      </details>
    </>
  );
}
