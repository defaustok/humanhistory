import Link from "next/link";

import { Brand } from "@/components/BrandMark";
import { BRAND } from "@/lib/brand";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/server-session";

export default async function NotFound() {
  const t = translator(await getLocale());
  return (
    <div className="center-page">
      <header className="center-top">
        <Link href="/" className="brand" aria-label={BRAND}>
          <Brand />
        </Link>
      </header>
      <main id="main" className="center-body" tabIndex={-1}>
        <p className="step-count mono">404</p>
        <h1 className="display display-sm">{t("notFound.title")}</h1>
        <p className="lede">{t("notFound.body")}</p>
        <div className="btn-row center-actions">
          <Link href="/" className="btn btn-primary">
            {t("notFound.home")}
          </Link>
        </div>
      </main>
    </div>
  );
}
