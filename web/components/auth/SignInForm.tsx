"use client";

import { ArrowLeft, EnvelopeSimple } from "@phosphor-icons/react/dist/ssr";
import { useEffect, useId, useRef, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { track } from "@/lib/analytics";
import { reloadTo } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import type { MessageKey } from "@/lib/i18n";

import { OTP_LENGTH, OtpInput } from "./OtpInput";

const RESEND_AFTER_S = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AuthError = { code?: string; status?: number; message?: string } | null | undefined;

/** Maps better-auth's error codes (and our invite-gate codes) to a message key. */
function errorKey(error: AuthError): MessageKey {
  if (!error) return "common.error";
  if (error.status === 429) return "signin.error.rateLimited";
  switch (error.code) {
    case "NOT_INVITED":
      return "signin.error.notInvited";
    case "ACCOUNT_DISABLED":
      return "signin.error.disabled";
    case "INVALID_OTP":
      return "signin.error.invalidCode";
    case "OTP_EXPIRED":
      return "signin.error.expired";
    case "TOO_MANY_ATTEMPTS":
      return "signin.error.tooManyAttempts";
    case "INVALID_EMAIL":
      return "signin.error.invalidEmail";
    default:
      return "common.error";
  }
}

type Props = { returnTo: string; reauth: boolean; devHint: boolean };

/** Email, then a 6-digit code. The code step auto-submits on the sixth digit. */
export function SignInForm({ returnTo, reauth, devHint }: Props) {
  const { t } = useI18n();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [note, setNote] = useState<MessageKey | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [clock, setClock] = useState(0);
  const emailId = useId();
  const errorId = useId();
  const codeLabelId = useId();
  const submitting = useRef(false);

  // The resend countdown.
  useEffect(() => {
    if (step !== "code") return;
    const timer = window.setInterval(() => setClock(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [step]);
  const secondsLeft = Math.max(0, Math.ceil((resendAt - clock) / 1000));

  const send = async (target: string): Promise<boolean> => {
    const { error: sendError } = await authClient.emailOtp.sendVerificationOtp({ email: target, type: "sign-in" });
    if (sendError) {
      setError(errorKey(sendError));
      return false;
    }
    const now = Date.now();
    setResendAt(now + RESEND_AFTER_S * 1000);
    setClock(now);
    return true;
  };

  const submitEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    const target = email.trim().toLowerCase();
    setNote(null);
    if (!EMAIL_RE.test(target)) {
      setError("signin.error.invalidEmail");
      return;
    }
    setBusy(true);
    setError(null);
    const sent = await send(target);
    setBusy(false);
    if (sent) {
      setEmail(target);
      setCode("");
      setStep("code");
      track("signin_code_sent");
    }
  };

  const verify = async (otp: string) => {
    if (submitting.current || otp.length !== OTP_LENGTH) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    setNote(null);
    const { error: verifyError } = await authClient.signIn.emailOtp({ email, otp });
    if (verifyError) {
      submitting.current = false;
      setBusy(false);
      setError(errorKey(verifyError));
      setCode("");
      return;
    }
    track("signin");
    // A full navigation so the server renders the next page with the new session cookie.
    reloadTo(returnTo);
  };

  const resend = async () => {
    if (secondsLeft > 0 || busy) return;
    setBusy(true);
    setError(null);
    const sent = await send(email);
    setBusy(false);
    if (sent) {
      setCode("");
      setNote("signin.resent");
    }
  };

  if (step === "email") {
    return (
      <>
        <h1 className="display display-sm">{t("signin.title")}</h1>
        <p className="lede">{t("signin.subtitle")}</p>
        {reauth ? (
          <p className="notice" role="status">
            {t("signin.reauth")}
          </p>
        ) : null}
        <form className="auth-form" onSubmit={submitEmail} noValidate>
          <div className="field">
            <label className="label" htmlFor={emailId}>
              {t("signin.email")}
            </label>
            <input
              id={emailId}
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={t("signin.emailPlaceholder")}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              disabled={busy}
              required
              autoFocus
            />
            {error ? (
              <p className="field-error" id={errorId} role="alert">
                {t(error)}
              </p>
            ) : null}
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <EnvelopeSimple size={14} weight="fill" aria-hidden="true" />}
            {busy ? t("signin.sending") : t("signin.sendCode")}
          </button>
        </form>
      </>
    );
  }

  return (
    <>
      <h1 className="display display-sm">{t("signin.codeTitle")}</h1>
      <p className="lede">{t("signin.codeSubtitle", { email })}</p>
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          void verify(code);
        }}
      >
        <div className="field">
          <span className="label" id={codeLabelId}>
            {t("signin.codeLabel")}
          </span>
          <OtpInput
            value={code}
            onChange={(next) => {
              setCode(next);
              if (error) setError(null);
            }}
            onComplete={(full) => void verify(full)}
            invalid={Boolean(error)}
            disabled={busy}
            labelledBy={codeLabelId}
            describedBy={error ? errorId : undefined}
          />
          {error ? (
            <p className="field-error" id={errorId} role="alert">
              {t(error)}
            </p>
          ) : note ? (
            <p className="form-note" role="status">
              {t(note)}
            </p>
          ) : null}
        </div>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || code.length !== OTP_LENGTH}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ? t("signin.verifying") : t("signin.verify")}
        </button>
        <div className="auth-alt">
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setStep("email");
              setError(null);
              setNote(null);
              setCode("");
            }}
            disabled={busy}
          >
            <ArrowLeft size={12} weight="bold" aria-hidden="true" /> {t("signin.changeEmail")}
          </button>
          {secondsLeft > 0 ? (
            <span className="mono" aria-live="off">
              {t("signin.resendIn", { s: secondsLeft })}
            </span>
          ) : (
            <button type="button" className="link-btn" onClick={() => void resend()} disabled={busy}>
              {t("signin.resend")}
            </button>
          )}
        </div>
        {devHint ? <p className="hint">{t("signin.devHint")}</p> : null}
      </form>
    </>
  );
}
