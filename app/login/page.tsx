"use client";
import RussianAccessNotice from "../components/RussianAccessNotice";

import styles from "../public-access-refresh.module.css";
import PublicHeader from "../components/PublicHeader";
import HomeContactFooter from "../components/HomeContactFooter";

import { FormEvent, Suspense, useState } from "react";
import {useSearchParams} from "next/navigation";
import {useLocale, useTranslations} from "next-intl";
import {rememberLocale} from "../../i18n/client-preference";
import recoveryStyles from "../account-recovery.module.css";
import { createClient } from "../../lib/supabase/client";

export default function LoginPage() {
  return <Suspense><LoginScreen /></Suspense>;
}

function LoginScreen() {
  const t = useTranslations("Login");
  const navigation = useTranslations("Header");
  const locale = useLocale();
  const administration = useSearchParams().get("role") === "admin";
  const background = "/images/client-login-bg.webp";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setError("");
    setPasswordVisible(false);
    setLoading(true);

    const supabase = createClient();

    try {
      const { data, error: authError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (authError || !data.user) {
        setError(t('invalid'));
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, is_active")
        .eq("id", data.user.id)
        .single();

      if (profileError || !profile) {
        await supabase.auth.signOut();
        setError(
          t('verify')
        );
        return;
      }

      if (!profile.is_active) {
        await supabase.auth.signOut();
        setError(
          t('inactive')
        );
        return;
      }

      if (["admin", "client", "partner"].includes(profile.role)) {
        // Best effort: telemetry must never block sign-in or expose credentials.
        void fetch('/api/visitor-activity', {method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({kind:'login',event_id:crypto.randomUUID()}),keepalive:true}).catch(()=>{});
      }
      rememberLocale(locale);

      switch (profile.role) {
        case "admin":
          window.location.replace("/admin");
          break;
        case "client":
        case "partner": {
          // An explicitly assigned Capital operator is still a standard
          // client/partner in the legacy profile model, never a global admin.
          // If the scoped RPC does not exist (e.g. Production before release),
          // preserve the regular private client destination.
          const { data: capitalScope, error: scopeError } = await supabase.rpc(
            "mzs_has_department_scope",
            { p_department: "capital" }
          );
          if (!scopeError && capitalScope === true) {
            window.location.replace("/admin/group/capital");
            break;
          }

          // An active Client/Partner account can also be a scoped property manager.
          // Ask the existing permission-checked endpoint rather than inferring
          // staff access from the email address, metadata, or client role.
          // Fail closed to the normal private dashboard when this check is unavailable.
          let propertyManager = false;
          try {
            const response = await fetch("/api/private/staff-access", {
              cache: "no-store",
              credentials: "same-origin",
            });
            if (response.ok) {
              const access: unknown = await response.json();
              propertyManager = !!access && typeof access === "object" &&
                "available" in access && access.available === true;
            }
          } catch {
            // A temporary staff service error must not block normal sign-in.
          }
          if (propertyManager) {
            window.location.replace("/staff");
            break;
          }
          // The server checks the active profile and explicit entity grant.
          let partnerAccess = false;
          try {
            const response = await fetch("/api/private/partner-access", {cache: "no-store", credentials: "same-origin"});
            if (response.ok) {
              const access: unknown = await response.json();
              partnerAccess = !!access && typeof access === "object" && "available" in access && access.available === true;
            }
          } catch { /* Preserve normal client access when the partner service is unavailable. */ }
          window.location.replace(partnerAccess ? "/private/partner" : "/private");
          break;
        }
        default:
          await supabase.auth.signOut();
          setError(t('role'));
          return;
      }


    } catch (err) {
      console.error("Login error:", err);
      setError(t('failed'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      className={`login-page ${styles.page} ${styles.loginPage}`}
      style={{
        position: "relative",
        isolation: "isolate",
        minHeight: "100dvh",
        backgroundColor: "#0b0b0a",
        backgroundImage: `url("${background}")`,
        backgroundPosition: "center center",
        backgroundSize: "cover",
        backgroundRepeat: "no-repeat",
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: -1,
          background:
            "linear-gradient(90deg,rgba(8,8,8,.77),rgba(8,8,8,.44) 65%,rgba(8,8,8,.35)),linear-gradient(0deg,rgba(8,8,8,.8),transparent 45%,rgba(8,8,8,.3))",
        }}
      />

      <PublicHeader />

      <section
        className="login-container"
        style={{ position: "relative" }}
      >
        <p className="eyebrow">{t("private_access")}</p>
        <h1 className={styles.loginTitle}>{t(administration ? "admin_title" : "title")}</h1>
        <p className="login-intro">
          {t(administration ? "admin_intro" : "intro")}
        </p>

        <RussianAccessNotice />
        <form
          className="login-form"
          onSubmit={handleLogin}
          aria-busy={loading}
        >
          <label>
            {t("email")}
            <input
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              disabled={loading}
            />
          </label>

          <div>
            <label htmlFor="login-password">{t("password")}</label>
            <div className={styles.passwordControl}>
              <input
                id="login-password"
                type={passwordVisible ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                disabled={loading}
              />
              <button
                type="button"
                className={styles.passwordToggle}
                aria-label={t(passwordVisible ? "hide_password" : "show_password")}
                title={t(passwordVisible ? "hide_password" : "show_password")}
                aria-controls="login-password"
                onClick={() => setPasswordVisible(visible => !visible)}
                disabled={loading}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                  {passwordVisible && <path d="m3 3 18 18" />}
                </svg>
              </button>
            </div>
          </div>

          <div className={recoveryStyles.forgotLinkRow}>
            <a
              href="/forgot-password"
              className={recoveryStyles.textLink}
            >
              {t("forgot")} →
            </a>
          </div>

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}

          <div className={styles.loginActions}>
            <button type="submit" disabled={loading}>
              {loading ? t("signing_in") : t("login") + " →"}
            </button>
            {!administration && <a href="/request-access" className={styles.requestAccessButton}
              onClick={() => rememberLocale(locale)}>
              {navigation("request_access")} →
            </a>}
          </div>
        </form>

        {!administration && <p className="login-note">
          {t("note")}
        </p>}
      </section>

      <div className={styles.publicFooter}>
        <HomeContactFooter />
      </div>
    </main>
  );
}
