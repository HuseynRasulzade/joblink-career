"use client";
import { KADR_APP } from "@/lib/hr-modules";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Building2, LockKeyhole, UserPlus, UserRound } from "lucide-react";
import { Field } from "./components";
import { localizeTree } from "./i18n";

export default function AccountLogin({
  onComplete,
  resetToken = "",
  onResetDone,
  mode,
}: {
  onComplete: (role: "candidate" | "company" | "admin") => Promise<void>;
  resetToken?: string;
  onResetDone?: () => void;
  // The top menu of the public page asks for the sign-in or the registration form; `n` changes on every request.
  mode?: { want: "login" | "register"; n: number };
}) {
  // "forgot" asks for a reset link by e-mail; "reset" sets the new password from that link.
  const [view, setView] = useState<"" | "forgot" | "reset" | "verify">(resetToken ? "reset" : "");
  const [verifyCode, setVerifyCode] = useState("");
  const [code, setCode] = useState("");
  const [twoFactor, setTwoFactor] = useState(false);
  const [info, setInfo] = useState("");
  const [register, setRegister] = useState(false);
  useEffect(() => {
    if (!mode || mode.n === 0) return;
    setRegister(mode.want === "register");
    if (!resetToken) setView("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode?.n]);
  // Cloudflare Turnstile robot check; shown only when the server has it switched on.
  type Turnstile = { render: (el: HTMLElement, options: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id?: string) => void };
  const turnstile = () => (window as unknown as { turnstile?: Turnstile }).turnstile;
  const [siteKey, setSiteKey] = useState("");
  const [robotToken, setRobotToken] = useState("");
  const robotBox = useRef<HTMLDivElement>(null);
  const robotId = useRef("");
  useEffect(() => {
    fetch("/api/joblink/auth/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then((response) => response.json() as Promise<{ turnstileSiteKey?: string }>)
      .then((data) => setSiteKey(data.turnstileSiteKey || ""))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!siteKey || view) return;
    let cancelled = false;
    const mount = () => {
      const api = turnstile();
      if (cancelled || !api || !robotBox.current) return false;
      robotId.current = api.render(robotBox.current, {
        sitekey: siteKey,
        callback: (token: string) => setRobotToken(token),
        "expired-callback": () => setRobotToken(""),
        "error-callback": () => setRobotToken(""),
      });
      return true;
    };
    if (!mount()) {
      let script = document.getElementById("turnstile-script") as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement("script");
        script.id = "turnstile-script";
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", mount);
    }
    return () => {
      cancelled = true;
      try {
        turnstile()?.remove(robotId.current);
      } catch {
        // The widget may already be gone.
      }
    };
  }, [siteKey, view, register]);
  // A visitor who came from a shared vacancy link is told why an account is needed.
  const [fromVacancy, setFromVacancy] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.get("job")) return;
     
    setFromVacancy(true);
    if (params.get("register") === "1") setRegister(true);
  }, []);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [role, setRole] = useState<"candidate" | "company">(KADR_APP ? "company" : "candidate");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submitSpecial() {
    setError("");
    setInfo("");
    setBusy(true);
    try {
      if (view === "verify") {
        const done = (await post("verify-code", { email, code: verifyCode })) as { role?: "candidate" | "company" | "admin" };
        await onComplete(done.role || role);
        return;
      }
      if (view === "forgot") {
        await post("forgot", { email });
        setInfo("Bu e-poçtla hesab varsa, şifrəni yeniləmək üçün link göndərildi. Qutunuzu (və spam qovluğunu) yoxlayın.");
      } else {
        if (password !== passwordConfirmation) throw new Error("Şifrələr uyğun gəlmir.");
        await post("reset", { token: resetToken, password });
        setPassword("");
        setPasswordConfirmation("");
        setInfo("Şifrə yeniləndi. İndi yeni şifrə ilə daxil ola bilərsiniz.");
        setView("");
        onResetDone?.();
      }
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setError("");
    setBusy(true);
    try {
      await post("resend-code", { email });
      setInfo("Yeni kod göndərildi. Qutunuzu (və spam qovluğunu) yoxlayın.");
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function post(action: string, payload: unknown) {
    const response = await fetch(`/api/joblink/auth/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) throw new Error(body.error || "Əməliyyat tamamlanmadı.");
    return body;
  }
  async function submit() {
    setError("");
    if (register && password !== passwordConfirmation) {
      setError("Şifrələr uyğun gəlmir.");
      return;
    }
    if (register && !accepted) {
      setError("Davam etmək üçün istifadə şərtləri və məxfilik siyasəti ilə razılaşın.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(
        `/api/joblink/auth/${register ? "register" : "login"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password, role, code, turnstile: robotToken, accept: register ? accepted : undefined }),
        },
      );
      const body = (await response.json()) as {
        error?: string;
        needsCode?: boolean;
        twoFactor?: boolean;
        role?: "candidate" | "company" | "admin";
      };
      if (body.twoFactor) setTwoFactor(true);
      if (body.needsCode) {
        // The account waits for the e-mailed code: show the code step instead of signing in.
        setVerifyCode("");
        setInfo(register ? "Təsdiq kodu e-poçt ünvanınıza göndərildi. 6 rəqəmli kodu yazın." : body.error || "");
        setView("verify");
        return;
      }
      if (!response.ok) throw new Error(body.error || "Giriş tamamlanmadı.");
      await onComplete(body.role || role);
    } catch (caught) {
      setError((caught as Error).message || "Giriş alınmadı.");
      // A robot token works once.
      if (siteKey) {
        setRobotToken("");
        try {
          turnstile()?.reset(robotId.current);
        } catch {
          // Nothing to reset.
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return localizeTree(
    <div className="account-login">
      <div className="assistant-icon">
        <LockKeyhole size={28} />
      </div>
      <h3>
        {view === "verify" ? "E-poçtunuzu təsdiqləyin" : register ? (KADR_APP ? "Kadr hesabınızı yaradın" : "JobMatch hesabınızı yaradın") : "Hesabınıza daxil olun"}
      </h3>
      <p>
        E-poçt və şifrənizlə istənilən müasir brauzerdən daxil ola bilərsiniz.
      </p>
      {fromVacancy && !view && (
        <div className="notice" role="status">
          Seçdiyiniz vakansiyaya müraciət etmək üçün {register ? "qeydiyyatdan keçin" : "daxil olun"}. Bundan sonra vakansiya avtomatik açılacaq.
        </div>
      )}
      {view ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submitSpecial();
          }}
        >
          {view === "verify" ? (
            <Field label={`E-poçt təsdiq kodu (${email})`}>
              <input inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required maxLength={6} value={verifyCode} onChange={(event) => setVerifyCode(event.target.value.replace(/\D/g, ""))} />
            </Field>
          ) : view === "forgot" ? (
            <Field label="E-poçt">
              <input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
          ) : (
            <>
              <Field label="Yeni şifrə">
                <input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
              </Field>
              <Field label="Yeni şifrəni təkrar yazın">
                <input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} />
              </Field>
            </>
          )}
          {info && <div className="notice" role="status">{info}</div>}
          {error && <div className="notice error" role="alert">{error}</div>}
          <button className="primary wide" disabled={busy}>
            {busy ? "Gözləyin…" : view === "verify" ? "Təsdiq et" : view === "forgot" ? "Sıfırlama linki göndər" : "Şifrəni yenilə"}
          </button>
          {view === "verify" && <button type="button" className="text-button" disabled={busy} onClick={() => void resend()}>Kodu yenidən göndər</button>}
          <button type="button" className="text-button" onClick={() => { setView(""); setError(""); setInfo(""); }}>Girişə qayıt</button>
        </form>
      ) : (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {register && (
          <>
            {!KADR_APP && (
            <div className="account-role-picker" role="radiogroup" aria-label="Hesab növü">
              <button
                type="button"
                role="radio"
                aria-checked={role === "candidate"}
                className={role === "candidate" ? "selected" : ""}
                onClick={() => setRole("candidate")}
              >
                <UserRound size={21} />
                <span><b>İş axtaran</b><small>CV yaradın və vakansiyalara müraciət edin</small></span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={role === "company"}
                className={role === "company" ? "selected" : ""}
                onClick={() => setRole("company")}
              >
                <Building2 size={21} />
                <span><b>Şirkət</b><small>Vakansiya yaradın və namizədləri idarə edin</small></span>
              </button>
            </div>
            )}
            <Field label={role === "company" ? "Şirkətin adı" : "Ad və soyad"}>
              <input
                autoComplete={role === "company" ? "organization" : "name"}
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
          </>
        )}
        <Field label="E-poçt">
          <input
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Şifrə">
          <input
            type="password"
            autoComplete={register ? "new-password" : "current-password"}
            required
            minLength={10}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {!register && twoFactor && (
          <Field label="Doğrulama kodu (autentifikator və ya ehtiyat kod)">
            <input autoComplete="one-time-code" inputMode="numeric" required maxLength={20} value={code} onChange={(event) => setCode(event.target.value)} />
          </Field>
        )}
        {register && (
          <>
            <Field label="Şifrəni təkrar yazın">
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
                value={passwordConfirmation}
                onChange={(event) =>
                  setPasswordConfirmation(event.target.value)
                }
              />
            </Field>
            <p className="fine-print muted">
              Şifrə ən azı 10 simvol olmalıdır.
            </p>
            <label className="consent-check" style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13 }}>
              <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} style={{ marginTop: 3 }} />
              <span><a href="/terms" target="_blank" rel="noreferrer">İstifadə şərtləri</a> və <a href="/privacy" target="_blank" rel="noreferrer">Məxfilik siyasəti</a> ilə tanış oldum və razıyam.</span>
            </label>
          </>
        )}
        {info && <div className="notice" role="status">{info}</div>}
        {error && (
          <div className="notice error" role="alert">
            {error}
          </div>
        )}
        {siteKey && <div ref={robotBox} className="robot-check" />}
        <button className="primary wide" disabled={busy}>
          <LockKeyhole size={17} />
          {busy ? "Gözləyin…" : register ? "Hesab yarat" : "Daxil ol"}
          <ArrowRight size={16} />
        </button>
        {!register && (
          <button type="button" className="text-button" onClick={() => { setView("forgot"); setError(""); setInfo(""); }}>
            Şifrəni unutmusunuz?
          </button>
        )}
      </form>
      )}
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={() => {
          setRegister(!register);
          setError("");
          setPasswordConfirmation("");
        }}
      >
        <UserPlus size={15} />
        {register ? "Hesabım var — daxil ol" : "Yeni hesab yarat"}
      </button>
      <p className="fine-print muted">
        Sessiya bu cihazda 7 gün qorunur. Şifrəniz açıq mətn kimi saxlanmır.
      </p>
      <p className="fine-print muted"><a href="/terms" target="_blank" rel="noreferrer">İstifadə şərtləri</a> · <a href="/privacy" target="_blank" rel="noreferrer">Məxfilik siyasəti</a></p>
    </div>,
  );
}
