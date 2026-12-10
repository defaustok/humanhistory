import type { FeedItem, StyleKey } from "./api-types";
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

type StyleSample = { headline: string; focus: string; bodies: Record<StyleKey, string> };

/** One story written four ways: the live preview on the style step. */
const SAMPLES: Record<Locale, StyleSample> = {
  en: {
    headline: "New night trains link Berlin, Vienna and Rome",
    focus: "You follow travel: overnight rail is becoming a real alternative to short flights in Europe.",
    bodies: {
      brief:
        "A nightly Berlin–Rome sleeper via Munich starts this weekend, plus three trains a week from Vienna to Venice. Cabins with a private shower start at €129.",
      context:
        "A nightly Berlin–Rome sleeper via Munich starts this weekend. It is the longest addition yet to a network that has grown every winter since 2021, as operators court travellers who would otherwise take short flights.\n\nDemand on existing routes is up 18% on last year.",
      simple:
        "From this weekend you can take a train that leaves Berlin in the evening and reaches Rome the next morning. You sleep on board in a small cabin; ones with their own shower cost from €129.\n\nThere are also new trains from Vienna to Venice three times a week.",
      story:
        "At 18:40 on Saturday the first sleeper to Rome will pull out of Berlin's main station, carrying passengers who will wake up somewhere past Florence.\n\nFor the operators behind it, the route is a bet that people will trade a two-hour flight for a night on the rails. So far, the bookings say they will.",
    },
  },
  ru: {
    headline: "Новые ночные поезда свяжут Берлин, Вену и Рим",
    focus: "Вы следите за путешествиями: ночные поезда становятся реальной альтернативой коротким перелётам в Европе.",
    bodies: {
      brief:
        "С этих выходных ежедневно курсирует ночной поезд Берлин — Рим через Мюнхен, а из Вены в Венецию — три рейса в неделю. Купе с душем — от €129.",
      context:
        "С этих выходных ежедневно курсирует ночной поезд Берлин — Рим через Мюнхен. Это самое длинное направление в сети, которая растёт каждую зиму с 2021 года: перевозчики переманивают тех, кто иначе полетел бы самолётом.\n\nСпрос на существующих маршрутах вырос на 18% за год.",
      simple:
        "С этих выходных можно сесть на поезд вечером в Берлине и утром быть в Риме. Ночью вы спите в небольшом купе; купе с собственным душем стоят от €129.\n\nЕщё появились поезда из Вены в Венецию — три раза в неделю.",
      story:
        "В субботу в 18:40 первый ночной поезд на Рим отойдёт от главного вокзала Берлина, и пассажиры проснутся где-то за Флоренцией.\n\nДля перевозчиков этот маршрут — ставка на то, что люди променяют двухчасовой перелёт на ночь в поезде. Судя по продажам билетов, ставка срабатывает.",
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
    body: sample.bodies[style],
    focus: sample.focus,
    priority: "normal",
    is_update: false,
    created_at: created,
    story_updated_at: created,
    sources: [
      { name: "Euronews", url: "https://www.euronews.com/travel", domain: "euronews.com", lang: "eng" },
      { name: "Deutsche Welle", url: "https://www.dw.com/en/travel", domain: "dw.com", lang: "eng" },
    ],
    reaction: null,
    saved: false,
    seen: false,
  };
}
