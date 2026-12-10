"use client";

import { ArrowLeft, Check, SignOut, Trash } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { AppShell } from "@/components/shell/AppShell";
import { ToastProvider, useToast } from "@/components/Toast";
import { track } from "@/lib/analytics";
import { api, clearOfflineCache, redirectToSignIn, reloadTo } from "@/lib/api-client";
import type { Catalog, Me, Profile, StyleKey } from "@/lib/api-types";
import { authClient } from "@/lib/auth-client";
import { countryList } from "@/lib/onboarding-data";

import { InterestsEditor } from "./InterestsEditor";
import { MemoEditor } from "./MemoEditor";

type Props = { me: Me; catalog: Catalog; unread: Record<string, number> };

export function SettingsApp(props: Props) {
  return (
    <ToastProvider>
      <Settings {...props} />
    </ToastProvider>
  );
}

function Settings({ me, catalog, unread }: Props) {
  const { t } = useI18n();
  const [interests, setInterests] = useState(me.interests);
  return (
    <AppShell active="settings" interests={interests} unread={unread} email={me.user.email}>
      <div className="feed-col settings">
        <header className="feed-head">
          <div className="feed-title">
            <h1>{t("settings.title")}</h1>
          </div>
          <Link href="/feed" className="btn btn-ghost btn-sm">
            <ArrowLeft size={14} weight="bold" aria-hidden="true" />
            {t("settings.back")}
          </Link>
        </header>

        <section className="panel" aria-labelledby="profile-title">
          <div className="panel-head">
            <h2 className="ui-heading" id="profile-title">
              {t("settings.profile")}
            </h2>
            <p>{t("settings.profile.hint")}</p>
          </div>
          <ProfileForm profile={me.profile!} catalog={catalog} />
        </section>

        <section className="panel" id="interests" aria-labelledby="interests-title">
          <div className="panel-head">
            <h2 className="ui-heading" id="interests-title">
              {t("settings.interests")}
            </h2>
            <p>{t("settings.interests.hint")}</p>
          </div>
          <InterestsEditor interests={interests} setInterests={setInterests} topics={catalog.topics} />
        </section>

        <section className="panel" id="memo" aria-labelledby="memo-title">
          <div className="panel-head">
            <h2 className="ui-heading" id="memo-title">
              {t("settings.memo.title")}
            </h2>
            <p>{t("settings.memo.hint")}</p>
          </div>
          <MemoEditor memo={me.profile?.memo ?? ""} updatedAt={me.profile?.memo_updated_at ?? null} />
        </section>

        <section className="panel" id="account" aria-labelledby="account-title">
          <div className="panel-head">
            <h2 className="ui-heading" id="account-title">
              {t("settings.account")}
            </h2>
            <p>{t("settings.signedInAs", { email: me.user.email })}</p>
          </div>
          <SignOutButton />
        </section>

        <section className="panel danger-panel" aria-labelledby="delete-title">
          <div className="panel-head">
            <h2 className="ui-heading" id="delete-title">
              {t("settings.delete.title")}
            </h2>
            <p>{t("settings.delete.body")}</p>
          </div>
          <DeleteAccount email={me.user.email} />
        </section>
      </div>
    </AppShell>
  );
}

type SaveState = "idle" | "saving" | "saved";

function ProfileForm({ profile, catalog }: { profile: Profile; catalog: Catalog }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [values, setValues] = useState({ language: profile.language, country: profile.country, style: profile.style });
  const [state, setState] = useState<SaveState>("idle");
  const languageId = useId();
  const countryId = useId();
  const styleName = useId();
  const countries = useMemo(() => countryList(locale), [locale]);

  const save = async (patch: Partial<typeof values>) => {
    const previous = values;
    setValues({ ...values, ...patch });
    setState("saving");
    const result = await api("PUT", "me/profile", patch);
    if (!result.ok) {
      setValues(previous);
      setState("idle");
      if (result.error === "unauthorized") redirectToSignIn();
      else toast({ message: t("common.error") });
      return;
    }
    setState("saved");
    track("profile_update", { field: Object.keys(patch)[0] ?? "" });
    // A new language changes the interface and the interest labels: render the page again.
    if (patch.language) router.refresh();
  };

  return (
    <div className="stack">
      <div className="field-grid">
        <div className="field">
          <label className="label" htmlFor={languageId}>
            {t("settings.language")}
          </label>
          <select
            id={languageId}
            className="input select"
            value={values.language}
            onChange={(e) => void save({ language: e.target.value })}
            disabled={state === "saving"}
          >
            {catalog.languages.map((language) => (
              <option key={language.code} value={language.code} lang={language.code}>
                {language.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor={countryId}>
            {t("settings.country")}
          </label>
          <select
            id={countryId}
            className="input select"
            value={values.country}
            onChange={(e) => void save({ country: e.target.value })}
            disabled={state === "saving"}
          >
            <option value="">{t("onboarding.country.none")}</option>
            {countries.map((country) => (
              <option key={country.code} value={country.code} suppressHydrationWarning>
                {country.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="fieldset">
        <legend className="label legend">{t("settings.style")}</legend>
        <div className="options options-2">
          {catalog.styles.map((style) => (
            <label key={style.key} className="option">
              <input
                type="radio"
                className="sr-only"
                name={styleName}
                value={style.key}
                checked={values.style === style.key}
                onChange={() => void save({ style: style.key as StyleKey })}
              />
              <span>{style.label[locale]}</span>
              <span className="option-sub">{style.description[locale]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <span className="save-state" role="status">
        {state === "saving" ? (
          <>
            <span className="spinner" aria-hidden="true" />
            {t("common.saving")}
          </>
        ) : state === "saved" ? (
          <>
            <Check size={12} weight="bold" aria-hidden="true" />
            {t("common.saved")}
          </>
        ) : null}
      </span>
    </div>
  );
}

function SignOutButton() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await Promise.all([authClient.signOut().catch(() => undefined), clearOfflineCache()]);
        track("signout");
        reloadTo("/");
      }}
    >
      {busy ? <span className="spinner" aria-hidden="true" /> : <SignOut size={14} weight="bold" aria-hidden="true" />}
      {t("settings.signOut")}
    </button>
  );
}

function DeleteAccount({ email }: { email: string }) {
  const { t } = useI18n();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"mismatch" | "reauth" | "error" | null>(null);
  const inputId = useId();
  const errorId = useId();
  const matches = confirm.trim().toLowerCase() === email.toLowerCase();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!matches) {
      setError("mismatch");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api("DELETE", "me", { confirm_email: confirm.trim() });
    if (result.ok) {
      track("account_delete");
      await Promise.all([authClient.signOut().catch(() => undefined), clearOfflineCache()]);
      reloadTo("/");
      return;
    }
    setBusy(false);
    if (result.error === "reauth_required") setError("reauth");
    else if (result.error === "unauthorized") redirectToSignIn();
    else if (result.error === "bad_request") setError("mismatch");
    else setError("error");
  };

  return (
    <form className="stack stack-sm" onSubmit={submit} noValidate>
      <div className="field">
        <label className="label" htmlFor={inputId}>
          {t("settings.delete.confirmLabel", { email })}
        </label>
        <input
          id={inputId}
          className="input"
          type="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value);
            if (error === "mismatch") setError(null);
          }}
          aria-invalid={error === "mismatch" || undefined}
          aria-describedby={error ? errorId : undefined}
          disabled={busy}
        />
        {error === "mismatch" ? (
          <p className="field-error" id={errorId} role="alert">
            {t("settings.delete.mismatch")}
          </p>
        ) : error === "error" ? (
          <p className="field-error" id={errorId} role="alert">
            {t("common.error")}
          </p>
        ) : null}
      </div>
      {error === "reauth" ? (
        <div className="notice" id={errorId} role="alert">
          <div className="stack stack-sm">
            <span>{t("settings.delete.reauth")}</span>
            <div>
              <a className="btn btn-primary btn-sm" href={`/signin?reauth=1&returnTo=${encodeURIComponent("/settings#account")}`}>
                {t("settings.delete.reauthButton")}
              </a>
            </div>
          </div>
        </div>
      ) : null}
      <div>
        <button type="submit" className="btn btn-danger" disabled={busy || !matches}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <Trash size={14} weight="fill" aria-hidden="true" />}
          {busy ? t("settings.delete.deleting") : t("settings.delete.button")}
        </button>
      </div>
    </form>
  );
}
