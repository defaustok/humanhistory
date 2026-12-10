import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SignInForm } from "@/components/auth/SignInForm";
import { Brand } from "@/components/BrandMark";
import { BRAND } from "@/lib/brand";
import { safeReturnTo } from "@/lib/format";
import { translator } from "@/lib/i18n";
import { isProductionRuntime } from "@/lib/runtime-env";
import { getLocale, getViewer } from "@/lib/server-session";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale());
  return { title: t("landing.signin"), robots: { index: false } };
}

export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const params = await searchParams;
  const reauth = params.reauth === "1";
  const returnTo = safeReturnTo(params.returnTo, reauth ? "/settings#account" : "/feed");

  // Already signed in: carry on, unless this is the fresh sign-in that account deletion asks for.
  if (!reauth && (await getViewer())) redirect(returnTo);

  const t = translator(await getLocale());
  return (
    <div className="center-page">
      <header className="center-top">
        <Link href="/" className="brand" aria-label={BRAND}>
          <Brand />
        </Link>
        <Link href="/" className="btn btn-ghost btn-sm">
          {t("common.back")}
        </Link>
      </header>
      <main id="main" className="center-body" tabIndex={-1}>
        <SignInForm returnTo={returnTo} reauth={reauth} devHint={!isProductionRuntime() && !process.env.RESEND_API_KEY} />
      </main>
    </div>
  );
}
