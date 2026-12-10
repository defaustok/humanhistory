import { describe, expect, it } from "vitest";

import { isDevMailboxOpen } from "../email/dev-mailbox";
import { emailLocaleFrom, signInCodeCopy } from "../email/copy";

import { en } from "./en";
import { localeFromAcceptLanguage, pickLanguage, regionFromAcceptLanguage, translator, uiLocaleOf } from "./index";
import { ru } from "./ru";

describe("i18n", () => {
  it("translates and interpolates", () => {
    expect(translator("ru")("feed.forYou")).toBe("Для вас");
    expect(translator("en")("signin.codeSubtitle", { email: "a@b.c" })).toContain("a@b.c");
  });

  it("falls back to English for unknown locales and missing keys", () => {
    expect(translator("de")("feed.forYou")).toBe("For you");
    expect(translator(undefined)("feed.saved")).toBe("Saved");
    // A key absent from ru falls back to its English text.
    const missing = (Object.keys(en) as Array<keyof typeof en>).find((k) => !(k in ru));
    if (missing) expect(translator("ru")(missing)).toBe(translator("en")(missing));
    expect(translator("ru")("nope" as keyof typeof en)).toBe("nope");
  });

  it("picks Russian plural forms", () => {
    const t = translator("ru");
    expect(t("feed.newStories", { n: 1 })).toBe("1 новая история");
    expect(t("feed.newStories", { n: 3 })).toBe("3 новые истории");
    expect(t("feed.newStories", { n: 5 })).toBe("5 новых историй");
    expect(t("feed.newStories", { n: 21 })).toBe("21 новая история");
    expect(translator("en")("feed.newStories", { n: 1 })).toBe("1 new story");
    expect(translator("en")("feed.newStories", { n: 2 })).toBe("2 new stories");
  });

  it("maps content languages to UI locales", () => {
    expect(uiLocaleOf("ru")).toBe("ru");
    expect(uiLocaleOf("uk")).toBe("en");
    expect(uiLocaleOf("ja")).toBe("en");
    expect(uiLocaleOf(null)).toBe("en");
  });

  it("reads Accept-Language by quality", () => {
    expect(localeFromAcceptLanguage("de-DE,ru;q=0.9,en;q=0.8")).toBe("ru");
    expect(localeFromAcceptLanguage("fr-FR,fr;q=0.9")).toBe("en");
    expect(localeFromAcceptLanguage("en;q=0.5, ru;q=0.7")).toBe("ru");
    expect(localeFromAcceptLanguage("")).toBe("en");
    expect(pickLanguage("uk-UA,uk;q=0.9", ["en", "uk"], "en")).toBe("uk");
    expect(regionFromAcceptLanguage("uk-UA,uk;q=0.9")).toBe("UA");
    expect(regionFromAcceptLanguage("en")).toBe("");
  });

  it("chooses the email language from the client hint, then Accept-Language", () => {
    expect(emailLocaleFrom(new Headers({ "x-ui-language": "ru", "accept-language": "en" }))).toBe("ru");
    expect(emailLocaleFrom(new Headers({ "accept-language": "ru-RU" }))).toBe("ru");
    expect(emailLocaleFrom(null)).toBe("en");
    expect(signInCodeCopy("ru", "123456", 10).subject).toContain("123456");
  });

  it("opens the dev mailbox only outside production with E2E_DEV_MAILBOX=1", () => {
    expect(isDevMailboxOpen({ E2E_DEV_MAILBOX: "1" }, false)).toBe(true);
    expect(isDevMailboxOpen({ E2E_DEV_MAILBOX: "1" }, true)).toBe(false);
    expect(isDevMailboxOpen({}, false)).toBe(false);
  });
});
