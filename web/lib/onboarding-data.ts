import type { FeedItem, NextStep, StyleKey } from "./api-types";
import type { Locale } from "./i18n";

/** ISO 3166-1 alpha-2 codes; names come from Intl.DisplayNames in the UI language. */
export const COUNTRY_CODES = (
  "AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM " +
  "FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM " +
  "JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO " +
  "MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT " +
  "PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM " +
  "TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW"
).split(" ");

export type CountryOption = { code: string; label: string; search: string };

function regionNames(locale: string): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames([locale], { type: "region" });
  } catch {
    return null;
  }
}

/** Every country named in `locale` and sorted for that language; `search` also matches English names and codes. */
export function countryList(locale: string): CountryOption[] {
  const local = regionNames(locale);
  const english = regionNames("en");
  const collator = new Intl.Collator(locale);
  return COUNTRY_CODES.map((code) => {
    const label = local?.of(code) ?? code;
    return { code, label, search: `${label} ${english?.of(code) ?? ""} ${code}`.toLowerCase() };
  })
    .filter((c) => c.label !== c.code)
    .sort((a, b) => collator.compare(a.label, b.label));
}

type StyleSample = { headline: string; forYou: string; next: NextStep[]; bottomLines: Record<StyleKey, string> };

/** One story written four ways: the live preview on the style step. */
const SAMPLES: Record<Locale, StyleSample> = {
  en: {
    headline: "New night trains link Berlin, Vienna and Rome",
    forYou: "Overnight rail is becoming a real alternative to short flights in Europe.",
    next: [
      { text: "More operators add sleeper routes for next winter", horizon: "months", likelihood: "likely" },
      { text: "Airlines trim some short Berlin–Rome flights", horizon: "years", likelihood: "possible" },
    ],
    bottomLines: {
      brief: "A nightly Berlin–Rome sleeper via Munich starts this weekend, plus three trains a week from Vienna to Venice. Cabins with a shower start at €129.",
      context:
        "A nightly Berlin–Rome sleeper starts this weekend: the longest addition yet to a network that has grown every winter since 2021, as rail courts people who would otherwise fly.",
      simple: "From this weekend you can board a train in Berlin in the evening, sleep in a small cabin and wake up in Rome.",
      story: "At 18:40 on Saturday the first sleeper to Rome pulls out of Berlin, carrying passengers who will wake up somewhere past Florence.",
    },
  },
  ru: {
    headline: "Новые ночные поезда свяжут Берлин, Вену и Рим",
    forYou: "Ночные поезда становятся реальной альтернативой коротким перелётам по Европе.",
    next: [
      { text: "Другие перевозчики добавят ночные маршруты к следующей зиме", horizon: "months", likelihood: "likely" },
      { text: "Авиакомпании сократят часть коротких рейсов Берлин — Рим", horizon: "years", likelihood: "possible" },
    ],
    bottomLines: {
      brief: "С этих выходных ежедневно ходит ночной поезд Берлин — Рим через Мюнхен, а из Вены в Венецию — три рейса в неделю. Купе с душем — от €129.",
      context:
        "С этих выходных ежедневно ходит ночной поезд Берлин — Рим. Это самое длинное направление в сети, которая растёт каждую зиму с 2021 года: железная дорога переманивает тех, кто иначе полетел бы.",
      simple: "С этих выходных можно вечером сесть на поезд в Берлине, выспаться в небольшом купе и проснуться в Риме.",
      story: "В субботу в 18:40 первый ночной поезд на Рим отойдёт от главного вокзала Берлина, и пассажиры проснутся где-то за Флоренцией.",
    },
  },
};

export function styleSample(locale: Locale, style: StyleKey, label: string, now: number): FeedItem {
  const sample = SAMPLES[locale];
  const created = new Date(now - 6 * 60_000).toISOString();
  return {
    id: 1,
    story_id: 1,
    interest_id: 1,
    interest_label: label,
    headline: sample.headline,
    bottom_line: sample.bottomLines[style],
    for_you: sample.forYou,
    next: sample.next,
    what_changed: null,
    explainer: "ready",
    priority: "normal",
    is_update: false,
    created_at: created,
    story_updated_at: created,
    source_count: 4,
    sources: [
      { name: "Euronews", url: "https://www.euronews.com/travel", domain: "euronews.com", lang: "eng" },
      { name: "Deutsche Welle", url: "https://www.dw.com/en/travel", domain: "dw.com", lang: "eng" },
    ],
    reaction: null,
    saved: false,
    seen: false,
  };
}
