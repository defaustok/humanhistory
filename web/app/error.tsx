"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Brand } from "@/components/BrandMark";
import { useI18n } from "@/components/I18nProvider";
import { BRAND } from "@/lib/brand";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="center-page">
      <header className="center-top">
        <Link href="/" className="brand" aria-label={BRAND}>
          <Brand />
        </Link>
      </header>
      <main id="main" className="center-body" tabIndex={-1}>
        <span className="dot dot-red" aria-hidden="true" />
        <h1 className="display display-sm">{t("error.title")}</h1>
        <p className="lede">{t("error.body")}</p>
        <div className="btn-row center-actions">
          <button type="button" className="btn btn-primary" onClick={reset}>
            {t("common.retry")}
          </button>
          <Link href="/" className="btn btn-secondary">
            {t("notFound.home")}
          </Link>
        </div>
      </main>
    </div>
  );
}
