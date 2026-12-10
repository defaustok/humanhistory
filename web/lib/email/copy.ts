import { BRAND } from "@/lib/brand";
import { type Locale, localeFromAcceptLanguage, uiLocaleOf } from "@/lib/i18n";

/** The header the auth client sets with the page's language (lib/auth-client.ts). */
export const UI_LANGUAGE_HEADER = "x-ui-language";

/** The language of a sign-in email: the page's own (client hint), else the browser's `Accept-Language`. */
export function emailLocaleFrom(headers: Headers | null | undefined): Locale {
  const hint = headers?.get(UI_LANGUAGE_HEADER)?.trim();
  if (hint) return uiLocaleOf(hint);
  return localeFromAcceptLanguage(headers?.get("accept-language"));
}

export type SignInCodeCopy = {
  subject: string;
  preview: string;
  title: string;
  intro: string;
  expiry: string;
  ignore: string;
  footer: string;
};

export function signInCodeCopy(locale: Locale, code: string, minutes: number): SignInCodeCopy {
  if (locale === "ru") {
    return {
      subject: `${code} — ваш код для входа в ${BRAND}`,
      preview: `Код для входа: ${code}. Действует ${minutes} минут.`,
      title: "Ваш код для входа",
      intro: `Введите этот код на странице входа в ${BRAND}.`,
      expiry: `Код действует ${minutes} минут и подходит только один раз.`,
      ignore: "Если вы не пытались войти, просто проигнорируйте это письмо — без кода в аккаунт не попасть.",
      footer: `${BRAND} — персональная лента новостей.`,
    };
  }
  return {
    subject: `${code} is your ${BRAND} sign-in code`,
    preview: `Your sign-in code is ${code}. It expires in ${minutes} minutes.`,
    title: "Your sign-in code",
    intro: `Enter this code on the ${BRAND} sign-in page.`,
    expiry: `It expires in ${minutes} minutes and works once.`,
    ignore: "If you didn't try to sign in, ignore this email. Nobody can get in without the code.",
    footer: `${BRAND} — your personal news feed.`,
  };
}

export function signInCodeText(copy: SignInCodeCopy, code: string): string {
  return [copy.title, "", copy.intro, "", code, "", copy.expiry, "", copy.ignore, "", "—", copy.footer].join("\n");
}
