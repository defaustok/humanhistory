import type { Horizon, Likelihood, Source } from "@/lib/api-types";

/**
 * Sample stories for fixture mode: plausible, neutral, written for local development, e2e and the
 * landing preview. Each copy is a card that reads in about ten seconds (headline, bottom line, why it
 * matters to this reader, what is likely to happen next) plus the mechanism (`why`) and the plain
 * facts the card stands on. Full explanations for a few stories live in explainers.ts; the fixture
 * derives the rest from this copy. Sources are real-looking publishers outside the PLAN.md deny-list.
 */

/** A consequence on the card; `who` feeds the explainer the fixture derives for stories without a full one. */
export type SampleNext = { text: string; horizon: Horizon; likelihood: Likelihood; who: string };

export type Copy = {
  headline: string;
  /** 1–2 sentences: what happened and what it means. */
  bottom_line: string;
  /** One sentence: why it matters to someone following this interest. May be "". */
  for_you: string;
  /** 0–2 consequences. */
  next: SampleNext[];
  /** 2 sentences: the mechanism, i.e. what this changes and for whom. */
  why: string;
  /** The plain facts, 2–4 sentences ("\n\n" between paragraphs allowed). */
  facts: string;
};

export type SampleStory = {
  key: string;
  topics: string[];
  countries: string[];
  significance: number;
  sources: Source[];
  en: Copy;
  ru: Copy;
  /** Update cards only: what is new since the reader's earlier card (1–2 sentences). */
  update?: { en: string; ru: string };
};

const src = (name: string, domain: string, path: string, lang = "eng"): Source => {
  const apex = domain.split(".").length === 2 || domain.endsWith(".co.uk");
  return { name, domain, url: `https://${apex ? `www.${domain}` : domain}${path}`, lang };
};

export const STORIES: SampleStory[] = [
  {
    key: "eu-ai-code",
    topics: ["ai", "law", "politics"],
    countries: ["EU"],
    significance: 82,
    sources: [
      src("Politico Europe", "politico.eu", "/article/eu-ai-act-code-of-practice-general-purpose-models/"),
      src("Euractiv", "euractiv.com", "/section/tech/news/ai-office-final-code/"),
      src("Le Monde", "lemonde.fr", "/en/economy/article/2026/12/10/ai-code/", "fra"),
    ],
    en: {
      headline: "EU finalises the rulebook for general-purpose AI models",
      bottom_line:
        "The EU has turned its AI Act into a concrete checklist for big model makers. Signing it is the easiest way to prove compliance before fines of up to 3% of turnover begin.",
      for_you:
        "If you build on large models in Europe, check whether your provider signs: non-signers face a slower, costlier route to proving compliance.",
      next: [
        {
          text: "The AI Office publishes a list of signatories, showing which models sold in Europe follow the code",
          horizon: "weeks",
          likelihood: "likely",
          who: "Businesses buying AI models",
        },
        {
          text: "At least one major US lab declines to sign and proves compliance its own way",
          horizon: "months",
          likelihood: "possible",
          who: "Large AI model providers",
        },
      ],
      why: "The AI Act sets broad duties; the code spells them out, and signing it becomes the standard way to show a model complies. Non-signers must make their own case, with fines of up to 3% of global turnover at stake — for a firm with a 10% margin, nearly a third of a year's profit.",
      facts:
        "The European Commission's AI Office published the final code of practice that tells makers of large AI models how to comply with the AI Act. Signatories commit to documenting training data, testing for systemic risks and reporting serious incidents within 15 days.\n\nCompanies that don't sign must prove compliance another way, and fines for the largest providers can reach 3% of global turnover from August 2027.",
    },
    ru: {
      headline: "ЕС утвердил свод правил для универсальных ИИ-моделей",
      bottom_line:
        "ЕС превратил AI Act в конкретный чек-лист для разработчиков крупных моделей. Подписать его — самый простой способ доказать соответствие закону до того, как начнутся штрафы до 3% выручки.",
      for_you:
        "Если вы строите продукты на крупных моделях в Европе, узнайте, подпишет ли кодекс ваш поставщик: остальным доказывать соответствие дольше и дороже.",
      next: [
        {
          text: "Офис по ИИ опубликует список подписантов — станет видно, какие модели на рынке ЕС следуют кодексу",
          horizon: "weeks",
          likelihood: "likely",
          who: "Компании, покупающие ИИ-модели",
        },
        {
          text: "Как минимум одна крупная американская лаборатория откажется подписывать и будет доказывать соответствие сама",
          horizon: "months",
          likelihood: "possible",
          who: "Крупные разработчики ИИ-моделей",
        },
      ],
      why: "AI Act задаёт общие обязанности, а кодекс расписывает их по пунктам, и подпись под ним становится стандартным способом показать, что модель соответствует закону. Остальным придётся доказывать это самостоятельно, а на кону штраф до 3% мировой выручки — для компании с маржой 10% это почти треть годовой прибыли.",
      facts:
        "Офис по ИИ Еврокомиссии опубликовал итоговый кодекс практик — инструкцию, как разработчикам крупных моделей соблюдать AI Act. Подписавшие обязуются документировать обучающие данные, проверять модели на системные риски и сообщать о серьёзных инцидентах в течение 15 дней.\n\nТем, кто не подпишет, придётся доказывать соответствие иначе. Штрафы для крупнейших поставщиков с августа 2027 года достигнут 3% мировой выручки.",
    },
  },
  {
    key: "open-weights-model",
    topics: ["ai", "technology", "startups"],
    countries: ["FR"],
    significance: 74,
    sources: [
      src("The Verge", "theverge.com", "/ai-artificial-intelligence/open-weights-reasoning-model"),
      src("TechCrunch", "techcrunch.com", "/2026/12/10/mistral-open-weights-release/"),
      src("Ars Technica", "arstechnica.com", "/ai/2026/12/open-model-benchmarks/"),
    ],
    en: {
      headline: "Paris lab releases an open-weights model that runs on a laptop GPU",
      bottom_line:
        "Mistral's free 24-billion-parameter model comes within a few points of last year's best closed systems and fits on one laptop GPU. What you can run yourself now trails the paid frontier by roughly a year.",
      for_you:
        "If you build on open models, last year's top-tier coding and maths runs locally, with no per-token bills and no data leaving your machine.",
      next: [
        {
          text: "Fine-tuned versions for specific languages and industries appear on public model hubs",
          horizon: "weeks",
          likelihood: "likely",
          who: "Teams building specialised AI tools",
        },
        {
          text: "Closed-model providers cut prices for their mid-size models to keep developers",
          horizon: "months",
          likelihood: "possible",
          who: "Developers paying for AI APIs",
        },
      ],
      why: "Open weights under Apache 2.0 mean anyone can run, modify and sell products on the model without paying Mistral. Fitting in 16 GB, the memory of a high-end laptop graphics card, moves capable AI from rented data-centre servers onto hardware a developer already owns.",
      facts:
        "Mistral released a 24-billion-parameter reasoning model under the Apache 2.0 licence. Independent benchmarks put it within a few points of last year's leading closed models on coding and maths, while fitting in 16 GB of memory when quantised.\n\nThe weights are free to download, and the company says enterprise revenue, not licensing, pays for the research.",
    },
    ru: {
      headline: "Парижская лаборатория выпустила открытую модель, которая работает на ноутбучной видеокарте",
      bottom_line:
        "Бесплатная модель Mistral на 24 млрд параметров отстаёт от прошлогодних закрытых лидеров всего на несколько пунктов и помещается на одну ноутбучную видеокарту. Модели, которые можно запустить у себя, теперь отстают от лучших платных примерно на год.",
      for_you:
        "Если вы строите на открытых моделях: уровень прошлогодних лидеров в коде и математике теперь доступен локально — без оплаты за токены и без отправки данных наружу.",
      next: [
        {
          text: "На открытых площадках появятся дообученные версии под отдельные языки и отрасли",
          horizon: "weeks",
          likelihood: "likely",
          who: "Команды, делающие узкие ИИ-продукты",
        },
        {
          text: "Поставщики закрытых моделей снизят цены на свои средние модели, чтобы удержать разработчиков",
          horizon: "months",
          likelihood: "possible",
          who: "Разработчики, платящие за ИИ-API",
        },
      ],
      why: "Открытые веса под Apache 2.0 означают, что модель можно запускать, менять и встраивать в платные продукты, ничего не платя Mistral. Объём в 16 ГБ — это память мощной ноутбучной видеокарты, так что сильный ИИ переезжает с арендованных серверов на железо, которое у разработчика уже есть.",
      facts:
        "Mistral опубликовала модель на 24 млрд параметров с режимом рассуждений под лицензией Apache 2.0. По независимым тестам она отстаёт от прошлогодних закрытых лидеров в программировании и математике всего на несколько пунктов, а после квантования помещается в 16 ГБ памяти.\n\nВеса можно скачать бесплатно; компания говорит, что исследования окупает корпоративная выручка, а не лицензии.",
    },
  },
  {
    key: "chip-export",
    topics: ["technology", "business", "politics"],
    countries: ["US", "NL", "CN"],
    significance: 69,
    sources: [
      src("Financial Times", "ft.com", "/content/asml-export-licences-december"),
      src("Nikkei Asia", "asia.nikkei.com", "/Business/Tech/Semiconductors/export-rules"),
    ],
    en: {
      headline: "Netherlands tightens export licences for chipmaking tools",
      bottom_line:
        "The Netherlands now requires licences for more chipmaking machines, matching US rules aimed at China. ASML says the hit is small; the bigger effect may be a faster Chinese push to build its own tools.",
      for_you:
        "For chip investors: ASML kept its forecast, but each new licence rule nudges Chinese fabs toward local suppliers such as Naura and SMEE.",
      next: [
        {
          text: "Chinese fabs place larger orders with domestic toolmakers such as Naura and SMEE",
          horizon: "months",
          likelihood: "likely",
          who: "Chinese chip equipment makers",
        },
        {
          text: "Beijing answers with new export curbs on rare metals used in chipmaking",
          horizon: "weeks",
          likelihood: "possible",
          who: "Western chip and electronics makers",
        },
      ],
      why: "Lithography prints a chip's circuits and deposition builds up its layers; without the newest machines a fab can't make leading-edge chips at scale. Matching the US list closes a gap that let Chinese buyers get from the Netherlands what Washington already blocked.",
      facts:
        "The Dutch government widened the list of lithography and deposition machines that need an export licence, aligning its rules with the latest US controls. ASML said the change affects a small share of its 2027 orders and kept its revenue forecast.\n\nAnalysts expect Chinese fabs to accelerate purchases of domestic equipment in response.",
    },
    ru: {
      headline: "Нидерланды ужесточили экспорт оборудования для производства чипов",
      bottom_line:
        "Нидерланды расширили список станков для производства чипов, на вывоз которых нужна лицензия, и сравнялись с правилами США против Китая. ASML называет ущерб небольшим; важнее другое — Китай, вероятно, быстрее перейдёт на своё оборудование.",
      for_you:
        "Для тех, кто инвестирует в чипы: ASML сохранила прогноз, но каждое новое ограничение подталкивает китайские фабрики к местным поставщикам вроде Naura и SMEE.",
      next: [
        {
          text: "Китайские фабрики увеличат заказы у местных производителей оборудования, таких как Naura и SMEE",
          horizon: "months",
          likelihood: "likely",
          who: "Китайские производители оборудования",
        },
        {
          text: "Пекин ответит новыми ограничениями на экспорт редких металлов для микроэлектроники",
          horizon: "weeks",
          likelihood: "possible",
          who: "Западные производители чипов и электроники",
        },
      ],
      why: "Литография печатает схемы чипа, напыление наращивает его слои; без новейших установок фабрика не может массово выпускать передовые чипы. Выравнивание с американским списком закрывает лазейку, через которую китайские покупатели получали из Нидерландов то, что Вашингтон уже запретил.",
      facts:
        "Правительство Нидерландов расширило список литографических и напылительных установок, для вывоза которых нужна лицензия, и выровняло правила с последними ограничениями США. ASML заявила, что изменения затронут небольшую часть заказов на 2027 год, и сохранила прогноз выручки.\n\nАналитики ожидают, что китайские фабрики в ответ ускорят закупки отечественного оборудования.",
    },
  },
  {
    key: "fusion-milestone",
    topics: ["science", "energy"],
    countries: ["GB"],
    significance: 71,
    sources: [
      src("Nature", "nature.com", "/articles/d41586-026-03912-x"),
      src("New Scientist", "newscientist.com", "/article/2026-fusion-record/"),
    ],
    en: {
      headline: "UK tokamak holds a fusion plasma for a record 9 minutes",
      bottom_line:
        "A British fusion machine kept its plasma stable for over nine minutes, three times its old record. It still makes no net power; the win is wall materials that survive the long runs a power plant needs.",
      for_you:
        "If you follow fusion timelines: walls that survive long runs are a hurdle as real as net energy, and this one just moved.",
      next: [
        {
          text: "Full results appear in a peer-reviewed journal, letting other labs check how the tiles held up",
          horizon: "months",
          likelihood: "likely",
          who: "Fusion researchers worldwide",
        },
        {
          text: "Private fusion firms adopt similar tungsten tiles in the pilot plants they are designing",
          horizon: "years",
          likelihood: "possible",
          who: "Private fusion companies",
        },
      ],
      why: "Nine minutes is still far from the hours a power plant must run, but every minute heats the wall further. Tiles that shed that heat without spitting metal into the plasma, which cools it and ends the run, remove a main reason long runs fail.",
      facts:
        "Engineers at the Culham campus sustained a high-confinement plasma for just over nine minutes, more than tripling the facility's previous record. The run used new tungsten wall tiles that shed heat without contaminating the plasma.\n\nThe team stresses that the machine still consumes far more energy than it produces; the result matters for the materials future power plants will need.",
    },
    ru: {
      headline: "Британский токамак удерживал плазму рекордные 9 минут",
      bottom_line:
        "Британская термоядерная установка удерживала плазму больше девяти минут — втрое дольше своего прежнего рекорда. Энергии она по-прежнему не даёт; успех в другом: стенки выдержали долгий запуск, какой понадобится электростанции.",
      for_you:
        "Если вы следите за сроками термоядерной энергетики: стенки, выдерживающие долгие запуски, — такое же реальное препятствие, как выход энергии, и здесь наметился сдвиг.",
      next: [
        {
          text: "Полные результаты выйдут в рецензируемом журнале, и другие лаборатории смогут проверить, как вели себя плитки",
          horizon: "months",
          likelihood: "likely",
          who: "Исследователи термоядерного синтеза",
        },
        {
          text: "Частные термоядерные компании возьмут похожие вольфрамовые плитки для своих пилотных станций",
          horizon: "years",
          likelihood: "possible",
          who: "Частные термоядерные компании",
        },
      ],
      why: "Девять минут — ещё далеко от многочасовой работы, нужной электростанции, но каждая минута сильнее нагревает стенку. Плитки, которые отводят тепло и не выбрасывают металл в плазму (он остужает её и обрывает запуск), снимают одну из главных причин, почему долгие запуски срываются.",
      facts:
        "Инженеры кампуса Калэм удерживали плазму в режиме высокого удержания чуть больше девяти минут — втрое дольше прежнего рекорда установки. Помог новый вольфрамовый слой стенок, который отводит тепло, не загрязняя плазму.\n\nКоманда подчёркивает: установка по-прежнему тратит намного больше энергии, чем производит. Результат важен для материалов будущих электростанций.",
    },
  },
  {
    key: "lunar-lander",
    topics: ["space", "science"],
    countries: ["EU"],
    significance: 66,
    sources: [
      src("Space.com", "space.com", "/esa-argonaut-lander-landing-site"),
      src("SpaceNews", "spacenews.com", "/esa-selects-argonaut-site/"),
    ],
    en: {
      headline: "ESA picks a lunar south pole landing site for its cargo lander",
      bottom_line:
        "Europe picked a sunlit ridge near the lunar south pole, beside craters that may hold ice, for its first Moon lander, due in 2031. It gives Europe a way to deliver cargo that doesn't depend on US missions.",
      for_you:
        "The US and China are both aiming crews at the lunar south pole; Europe now has a spot of its own there.",
      next: [
        {
          text: "ESA selects the first Argonaut payloads, including instruments to look for water ice",
          horizon: "months",
          likelihood: "likely",
          who: "European space scientists",
        },
        {
          text: "The 2031 launch date slips by a year or more",
          horizon: "years",
          likelihood: "possible",
          who: "European space industry",
        },
      ],
      why: "Near-constant sunlight lets a lander run on solar panels instead of batteries that would have to last the two-week lunar night. Being a few kilometres from shadowed craters puts possible water ice, a source of drinking water, oxygen and rocket fuel, within rover reach.",
      facts:
        "The European Space Agency chose a ridge near Shackleton crater for the first Argonaut cargo mission, planned for 2031. The site gets near-continuous sunlight for solar power and sits a few kilometres from permanently shadowed craters that may hold water ice.\n\nArgonaut is designed to deliver up to 1.5 tonnes of equipment, from rovers to radio telescopes.",
    },
    ru: {
      headline: "ЕКА выбрало место посадки у южного полюса Луны для грузового модуля",
      bottom_line:
        "Европа выбрала освещённый солнцем хребет у южного полюса Луны, рядом с кратерами, где может быть лёд, для своего первого лунного модуля, который полетит в 2031 году. У Европы появится способ доставлять грузы, не завися от американских миссий.",
      for_you: "США и Китай нацеливают пилотируемые миссии на южный полюс Луны; теперь и у Европы есть там своё место.",
      next: [
        {
          text: "ЕКА выберет первые грузы для Argonaut, включая приборы для поиска водяного льда",
          horizon: "months",
          likelihood: "likely",
          who: "Европейские планетологи",
        },
        {
          text: "Запуск сдвинется с 2031 года на год или больше",
          horizon: "years",
          likelihood: "possible",
          who: "Европейская космическая отрасль",
        },
      ],
      why: "Почти постоянное солнце позволяет модулю работать от солнечных панелей, а не от батарей, которым пришлось бы пережить двухнедельную лунную ночь. До затенённых кратеров всего несколько километров, а значит, возможный водяной лёд — источник питьевой воды, кислорода и ракетного топлива — окажется в пределах досягаемости лунохода.",
      facts:
        "Европейское космическое агентство выбрало хребет у кратера Шеклтон для первой миссии грузового модуля Argonaut, запланированной на 2031 год. Солнце там светит почти непрерывно, а в нескольких километрах — вечно затенённые кратеры, где может быть водяной лёд.\n\nArgonaut рассчитан на доставку до 1,5 тонны грузов — от луноходов до радиотелескопов.",
    },
  },
  {
    key: "starship-propellant",
    topics: ["space", "technology"],
    countries: ["US"],
    significance: 70,
    sources: [
      src("Ars Technica", "arstechnica.com", "/space/2026/12/starship-propellant-transfer/"),
      src("SpaceNews", "spacenews.com", "/starship-orbital-refuelling-test/"),
      src("Space.com", "space.com", "/starship-refuelling-test-results"),
    ],
    en: {
      headline: "Two Starships transfer propellant in orbit for the first time",
      bottom_line:
        "SpaceX moved about 40 tonnes of liquid oxygen between two Starships in orbit, the step NASA's next Moon landing depends on. SpaceX says it went as planned; a landing will need many such transfers.",
      for_you:
        "If you're watching the Artemis schedule: the main untested step before NASA's next Moon landing has been tried once, and SpaceX says it worked.",
      next: [
        {
          text: "SpaceX repeats the test with liquid methane, the other half of Starship's propellant",
          horizon: "months",
          likelihood: "likely",
          who: "NASA's Artemis programme",
        },
        {
          text: "Blue Origin, NASA's second lander supplier, schedules its own in-orbit refuelling test",
          horizon: "months",
          likelihood: "possible",
          who: "Blue Origin's lunar lander team",
        },
      ],
      why: "Starship burns most of its propellant just reaching orbit, so to go on to the Moon it has to be refilled by tanker flights. SpaceX says boil-off losses were lower than modelled; if that holds, each mission needs fewer tankers, which shortens and cheapens the whole campaign.",
      facts:
        "SpaceX docked two Starship vehicles in low Earth orbit and moved about 40 tonnes of liquid oxygen between them. The company said the transfer ran at the planned rate, with boil-off losses lower than modelled.\n\nOrbital refuelling is the main open step before a Starship can carry NASA astronauts to the lunar surface.",
    },
    ru: {
      headline: "Два корабля Starship впервые перекачали топливо на орбите",
      bottom_line:
        "SpaceX перекачала около 40 тонн жидкого кислорода между двумя кораблями Starship на орбите — шаг, от которого зависит следующая высадка NASA на Луну. По словам компании, всё прошло по плану, но для высадки таких перекачек понадобится много.",
      for_you:
        "Если вы следите за графиком Artemis: главный непроверенный шаг перед следующей высадкой NASA на Луну впервые опробован, и, по словам SpaceX, удачно.",
      next: [
        {
          text: "SpaceX повторит испытание с жидким метаном — второй половиной топлива Starship",
          horizon: "months",
          likelihood: "likely",
          who: "Лунная программа NASA Artemis",
        },
        {
          text: "Blue Origin, второй поставщик посадочных модулей для NASA, назначит свою проверку дозаправки на орбите",
          horizon: "months",
          likelihood: "possible",
          who: "Команда лунного модуля Blue Origin",
        },
      ],
      why: "Starship сжигает большую часть топлива, только чтобы выйти на орбиту, поэтому для полёта к Луне его нужно дозаправить с помощью кораблей-танкеров. SpaceX говорит, что потери на испарение оказались ниже расчётных; если это подтвердится, на каждую миссию понадобится меньше танкеров, а вся кампания станет короче и дешевле.",
      facts:
        "SpaceX состыковала два корабля Starship на низкой околоземной орбите и перекачала между ними около 40 тонн жидкого кислорода. По словам компании, перекачка шла с расчётной скоростью, а потери на испарение оказались ниже модели.\n\nДозаправка на орбите — главный нерешённый шаг перед тем, как Starship сможет доставить астронавтов NASA на Луну.",
    },
  },
  {
    key: "ecb-rates",
    topics: ["markets", "business"],
    countries: ["EU"],
    significance: 64,
    sources: [
      src("Bloomberg", "bloomberg.com", "/news/articles/2026-12-10/ecb-holds-rates"),
      src("Financial Times", "ft.com", "/content/ecb-december-decision"),
    ],
    en: {
      headline: "ECB holds rates at 2% and signals a long pause",
      bottom_line:
        "The ECB held its deposit rate at 2% and signalled no cuts soon, since its forecasts put inflation near target. Eurozone borrowing costs will likely stay about where they are well into next year.",
      for_you:
        "For eurozone savers and borrowers: savings rates and variable mortgage rates are unlikely to move much before mid-2027.",
      next: [
        {
          text: "The ECB keeps the deposit rate at 2% at its first meeting of 2027",
          horizon: "weeks",
          likelihood: "likely",
          who: "Eurozone borrowers and savers",
        },
        {
          text: "Banks stop trimming the interest they pay on savings accounts",
          horizon: "months",
          likelihood: "possible",
          who: "Eurozone savers",
        },
      ],
      why: "The deposit rate is what banks earn on cash parked at the ECB, and it sets the floor for what they pay savers and charge borrowers. With inflation forecast at 1.9% and growth at 1.2%, near the bank's comfort zone, there is little pressure to move it either way.",
      facts:
        "The European Central Bank kept its deposit rate at 2% for a fourth straight meeting. New staff projections see inflation at 1.9% next year and growth of 1.2%, close to the bank's comfort zone.\n\nThe euro edged higher after President Lagarde said the bar for another cut was \"high\".",
    },
    ru: {
      headline: "ЕЦБ сохранил ставку на уровне 2% и намекнул на долгую паузу",
      bottom_line:
        "ЕЦБ сохранил депозитную ставку на уровне 2% и дал понять, что снижать её пока не будет: по его прогнозам, инфляция и так близка к цели. Кредиты в еврозоне, скорее всего, и в следующем году будут стоить примерно столько же.",
      for_you:
        "Для вкладчиков и заёмщиков в еврозоне: ставки по вкладам и плавающие ставки по ипотеке вряд ли заметно изменятся до середины 2027 года.",
      next: [
        {
          text: "На первом заседании 2027 года ЕЦБ снова оставит депозитную ставку на уровне 2%",
          horizon: "weeks",
          likelihood: "likely",
          who: "Заёмщики и вкладчики еврозоны",
        },
        {
          text: "Банки перестанут снижать проценты по сберегательным счетам",
          horizon: "months",
          likelihood: "possible",
          who: "Вкладчики еврозоны",
        },
      ],
      why: "Депозитная ставка — это процент, который банки получают за деньги, оставленные в ЕЦБ; от неё отталкиваются ставки по вкладам и кредитам. При прогнозе инфляции 1,9% и роста 1,2%, то есть около целевых ориентиров, давления менять её в ту или другую сторону почти нет.",
      facts:
        "Европейский центральный банк четвёртое заседание подряд оставил депозитную ставку на уровне 2%. Новые прогнозы предполагают инфляцию 1,9% и рост экономики 1,2% в следующем году — близко к целевым ориентирам.\n\nЕвро немного подорожал после слов Кристин Лагард о том, что планка для нового снижения «высока».",
    },
  },
  {
    key: "oil-opec",
    topics: ["markets", "energy", "world"],
    countries: ["SA", "RU"],
    significance: 61,
    sources: [
      src("Bloomberg", "bloomberg.com", "/news/articles/2026-12-09/opec-output-decision"),
      src("Al Jazeera", "aljazeera.com", "/economy/2026/12/9/opec-agrees-output"),
    ],
    en: {
      headline: "OPEC+ extends output cuts into the second quarter",
      bottom_line:
        "OPEC+ will keep 2.2 million barrels a day off the market until July, propping up prices as Chinese demand softens. Brent rose 2% to $68, still below its 2023 average of about $80.",
      for_you:
        "For anyone budgeting for fuel or freight: extending the cuts props up oil prices, so cheaper diesel before summer is unlikely.",
      next: [
        {
          text: "Brent stays below $75 a barrel through the first quarter",
          horizon: "months",
          likelihood: "possible",
          who: "Airlines and fuel buyers",
        },
        {
          text: "Some members pump above their quotas, weakening the cut's effect on prices",
          horizon: "months",
          likelihood: "likely",
          who: "Oil traders and importers",
        },
      ],
      why: "2.2 million barrels a day is about 2% of what the world uses, so holding it back props up prices that softer demand would otherwise push down. Every $10 on a barrel adds about 6 cents to a litre of fuel before tax, so the decision reaches pumps and freight bills within weeks.",
      facts:
        "The producer group agreed to keep 2.2 million barrels a day of voluntary cuts in place until the end of June. Brent crude rose 2% to $68 a barrel on the news.\n\nDelegates cited softer demand in China and rising supply from Brazil and Guyana.",
    },
    ru: {
      headline: "ОПЕК+ продлила сокращение добычи на второй квартал",
      bottom_line:
        "ОПЕК+ до июля будет держать 2,2 млн баррелей в сутки вне рынка, поддерживая цены на фоне слабеющего спроса в Китае. Brent подорожала на 2%, до $68 за баррель, — это всё ещё ниже среднего уровня 2023 года, около $80.",
      for_you:
        "Если вы планируете расходы на топливо или перевозки: продление сокращений поддерживает цены на нефть, так что дизель вряд ли подешевеет до лета.",
      next: [
        {
          text: "Brent продержится ниже $75 за баррель весь первый квартал",
          horizon: "months",
          likelihood: "possible",
          who: "Авиакомпании и покупатели топлива",
        },
        {
          text: "Часть участников будет добывать сверх квот, ослабляя эффект сокращения",
          horizon: "months",
          likelihood: "likely",
          who: "Нефтетрейдеры и импортёры",
        },
      ],
      why: "Объём в 2,2 млн баррелей в сутки — около 2% мирового потребления, и, удерживая его, альянс не даёт ценам упасть из-за слабого спроса. Каждые $10 на баррель добавляют около 6 центов к литру топлива до налогов, поэтому решение доходит до заправок и счетов за перевозки за считаные недели.",
      facts:
        "Альянс договорился сохранить добровольное сокращение добычи на 2,2 млн баррелей в сутки до конца июня. Нефть Brent подорожала на 2%, до $68 за баррель.\n\nДелегаты сослались на слабеющий спрос в Китае и растущие поставки из Бразилии и Гайаны.",
    },
  },
  {
    key: "startup-round",
    topics: ["startups", "ai", "business"],
    countries: ["UA", "US"],
    significance: 55,
    sources: [
      src("TechCrunch", "techcrunch.com", "/2026/12/10/ukrainian-robotics-series-b/"),
      src("Kyiv Independent", "kyivindependent.com", "/ukrainian-robotics-startup-raises/"),
    ],
    en: {
      headline: "Ukrainian robotics startup raises $60 million for warehouse automation",
      bottom_line:
        "Dronestack raised $60 million on the strength of robots that work on ordinary warehouse shelves, so customers skip costly rebuilds. Its 180 engineers stay in Ukraine, a sign investors will now fund hardware built there in wartime.",
      for_you:
        "Among the year's largest rounds for Ukrainian hardware, it gives the next Kyiv robotics team a reference deal to pitch against.",
      next: [
        {
          text: "Dronestack robots go live in warehouses run by its two European logistics investors",
          horizon: "months",
          likelihood: "likely",
          who: "European warehouse operators",
        },
        {
          text: "More US funds lead rounds in Ukrainian hardware startups",
          horizon: "months",
          likelihood: "possible",
          who: "Ukrainian hardware founders",
        },
      ],
      why: "Most warehouse automation means rebuilding racks or floors, adding cost and weeks of downtime before the first order is picked. Robots that use standard shelves skip that step, which helps explain why two logistics groups invested alongside the lead fund.",
      facts:
        "Kyiv-founded Dronestack closed a Series B led by a Silicon Valley fund, with participation from two European logistics groups. Its robots pick items from standard warehouse shelves without retrofitting, and are already running at 40 sites.\n\nThe company will keep its engineering team of 180 in Ukraine and open an office in Rotterdam.",
    },
    ru: {
      headline: "Украинский робототехнический стартап привлёк $60 млн на автоматизацию складов",
      bottom_line:
        "Dronestack привлекла $60 млн благодаря роботам, которые работают с обычными складскими стеллажами, — клиентам не нужно перестраивать склад. Инженерная команда из 180 человек остаётся в Украине: инвесторы готовы финансировать «железо», которое разрабатывают там во время войны.",
      for_you:
        "Это один из крупнейших раундов года для украинского hardware: следующей киевской робототехнической команде будет на что ссылаться в разговорах с инвесторами.",
      next: [
        {
          text: "Роботы Dronestack заработают на складах двух европейских логистических групп-инвесторов",
          horizon: "months",
          likelihood: "likely",
          who: "Европейские складские операторы",
        },
        {
          text: "Американские фонды чаще станут лидировать в раундах украинских hardware-стартапов",
          horizon: "months",
          likelihood: "possible",
          who: "Основатели украинских hardware-стартапов",
        },
      ],
      why: "Обычно автоматизация склада означает перестройку стеллажей или полов — это дополнительные расходы и недели простоя до первого собранного заказа. Роботы, работающие с обычными стеллажами, этот шаг пропускают; отчасти поэтому в раунд вместе с ведущим фондом вошли две логистические группы.",
      facts:
        "Основанная в Киеве Dronestack закрыла раунд серии B во главе с фондом из Кремниевой долины при участии двух европейских логистических групп. Её роботы собирают заказы с обычных складских стеллажей без переоборудования и уже работают на 40 площадках.\n\nИнженерная команда из 180 человек останется в Украине, а в Роттердаме откроется офис.",
    },
  },
  {
    key: "climate-fund",
    topics: ["climate", "world", "politics"],
    countries: ["BR"],
    significance: 63,
    sources: [
      src("Carbon Brief", "carbonbrief.org", "/forest-fund-first-payouts/"),
      src("Deutsche Welle", "dw.com", "/en/tropical-forest-fund-first-payments/a-71234567"),
    ],
    en: {
      headline: "Tropical forest fund makes its first payments to 11 countries",
      bottom_line:
        "A new fund has begun paying 11 countries $4 a hectare for forest still standing, checked by satellite. It makes a living forest worth money while it stands, not only once it is cut.",
      for_you:
        "If you follow climate finance: this puts a public price on standing forest that carbon markets and donors will be measured against.",
      next: [
        {
          text: "More forest countries apply to join, pressing donors to enlarge the fund",
          horizon: "months",
          likelihood: "likely",
          who: "Tropical forest countries",
        },
        {
          text: "A dispute over satellite readings delays at least one country's payment",
          horizon: "months",
          likelihood: "possible",
          who: "Governments receiving payments",
        },
      ],
      why: "At $4 a hectare, every 10 million hectares kept standing earns $40 million, money that competes with what the land would earn cleared for cattle or soy. Because payment stops if deforestation rises above agreed levels, governments now have a budget reason to enforce their own forest laws.",
      facts:
        "The Tropical Forests Forever Facility paid out $380 million to countries that kept deforestation below agreed levels, with Brazil, Colombia and Indonesia receiving the largest shares. Payments are calculated from satellite data at $4 per hectare of standing forest.\n\nAt least 20% of each payment must go to Indigenous and local communities.",
    },
    ru: {
      headline: "Фонд тропических лесов сделал первые выплаты 11 странам",
      bottom_line:
        "Новый фонд начал платить 11 странам по $4 за гектар сохранённого леса, проверяя его по спутниковым снимкам. Живой лес теперь приносит деньги, пока стоит, а не только после вырубки.",
      for_you:
        "Если вы следите за климатическим финансированием: у сохранённого леса появилась публичная цена, с которой будут сравнивать углеродные рынки и доноров.",
      next: [
        {
          text: "К фонду захотят присоединиться новые лесные страны, и донорам придётся его увеличивать",
          horizon: "months",
          likelihood: "likely",
          who: "Страны с тропическими лесами",
        },
        {
          text: "Спор о спутниковых данных задержит выплату хотя бы одной стране",
          horizon: "months",
          likelihood: "possible",
          who: "Правительства — получатели выплат",
        },
      ],
      why: "При $4 за гектар каждые 10 млн гектаров сохранённого леса приносят $40 млн — деньги, которые конкурируют с доходом от расчистки земли под скот или сою. Выплата прекращается, если вырубка превышает согласованный уровень, поэтому у правительств появляется бюджетный стимул соблюдать собственные лесные законы.",
      facts:
        "Фонд Tropical Forests Forever выплатил $380 млн странам, удержавшим вырубку ниже согласованного уровня; больше всех получили Бразилия, Колумбия и Индонезия. Выплаты считают по спутниковым данным — $4 за гектар сохранённого леса.\n\nНе менее 20% каждой выплаты должно доставаться коренным и местным общинам.",
    },
  },
  {
    key: "heat-pumps",
    topics: ["energy", "climate", "business"],
    countries: ["DE", "PL"],
    significance: 48,
    sources: [
      src("Clean Energy Wire", "cleanenergywire.org", "/news/heat-pump-sales-2026"),
      src("Deutsche Welle", "dw.com", "/en/heat-pump-sales-recover/a-71230011"),
    ],
    en: {
      headline: "Heat pump sales recover in Germany and Poland after two slow years",
      bottom_line:
        "Heat pump installations rose 34% on a year earlier once subsidy rules stopped changing and heating electricity got cheaper. It suggests the two-year slump was driven by policy confusion more than doubts about the technology.",
      for_you:
        "If you're weighing a heat pump: subsidies are now predictable enough to plan around, but installer waits may grow as demand returns.",
      next: [
        {
          text: "Installer waiting times lengthen in Germany as demand outpaces trained fitters",
          horizon: "months",
          likelihood: "likely",
          who: "Homeowners planning a heat pump",
        },
        {
          text: "Full-year German sales match the 2023 record",
          horizon: "months",
          likelihood: "unlikely",
          who: "Heat pump manufacturers",
        },
      ],
      why: "A heat pump costs more to install than a gas boiler, so households buy when subsidies are reliable and electricity is cheap relative to gas. Both improved this year, and a 34% jump shows how sensitive demand is to that running-cost gap.",
      facts:
        "Installations rose 34% year on year in the third quarter, according to the European Heat Pump Association. Industry groups credit steadier subsidy rules and lower electricity tariffs for households that heat with power.\n\nManufacturers that cut shifts in 2024 are now hiring again.",
    },
    ru: {
      headline: "Продажи тепловых насосов в Германии и Польше восстановились после двух слабых лет",
      bottom_line:
        "Установки тепловых насосов выросли на 34% год к году, как только правила субсидий перестали меняться, а электричество для отопления подешевело. Похоже, двухлетний спад объяснялся неразберихой в политике, а не сомнениями в самой технологии.",
      for_you:
        "Если вы присматриваетесь к тепловому насосу: на субсидии теперь можно рассчитывать, но очередь к монтажникам может вырасти вместе со спросом.",
      next: [
        {
          text: "В Германии вырастут сроки ожидания монтажа: спрос обгоняет число обученных мастеров",
          horizon: "months",
          likelihood: "likely",
          who: "Владельцы домов, планирующие насос",
        },
        {
          text: "Годовые продажи в Германии повторят рекорд 2023 года",
          horizon: "months",
          likelihood: "unlikely",
          who: "Производители тепловых насосов",
        },
      ],
      why: "Тепловой насос дороже в установке, чем газовый котёл, поэтому семьи покупают его, когда субсидии предсказуемы, а электричество дёшево по сравнению с газом. В этом году улучшилось и то и другое, и рост на 34% показывает, насколько спрос чувствителен к разнице в стоимости отопления.",
      facts:
        "По данным Европейской ассоциации тепловых насосов, в третьем квартале установки выросли на 34% год к году. Отрасль объясняет это стабильными правилами субсидий и сниженными тарифами для домов с электроотоплением.\n\nПроизводители, сокращавшие смены в 2024 году, снова нанимают людей.",
    },
  },
  {
    key: "malaria-vaccine",
    topics: ["health", "science", "world"],
    countries: ["NG", "GH"],
    significance: 68,
    sources: [
      src("STAT", "statnews.com", "/2026/12/10/malaria-vaccine-rollout-results/"),
      src("Nature", "nature.com", "/articles/d41586-026-03877-z"),
    ],
    en: {
      headline: "Malaria vaccine rollout cuts child deaths by a fifth in first districts",
      bottom_line:
        "In the first districts to use the R21 malaria vaccine, deaths among children under five fell by about a fifth, early data show. Money for doses, not factory capacity, now decides how many more children get it.",
      for_you:
        "If you follow global health: a 21% drop in child deaths compares with 13% in pilots of the older RTS,S vaccine.",
      next: [
        {
          text: "Gavi asks donors for more money to extend vaccination to waiting districts",
          horizon: "months",
          likelihood: "likely",
          who: "Children in high-malaria districts",
        },
        {
          text: "Every high-risk district in the 14 countries is vaccinating within two years",
          horizon: "years",
          likelihood: "unlikely",
          who: "Families in malaria-endemic areas",
        },
      ],
      why: "Malaria kills around 600,000 people a year, most of them African children under five, so a fifth fewer child deaths could mean tens of thousands of lives a year if the rollout widens. With more than 40 million doses a year, enough for about 10 million children on the four-dose schedule, the limit is the money to buy and deliver them.",
      facts:
        "Early data from 14 African countries using the R21 vaccine show a 21% drop in deaths among children under five in districts that started vaccinating in 2024. Hospital admissions for severe malaria fell by about a third.\n\nThe WHO says supply now exceeds 40 million doses a year, and funding, not production, is the limit.",
    },
    ru: {
      headline: "Вакцина от малярии снизила детскую смертность на пятую часть в первых районах",
      bottom_line:
        "В первых районах, где применяют вакцину R21, смертность детей до пяти лет снизилась примерно на пятую часть, показывают предварительные данные. Сколько ещё детей получат прививку, теперь зависит от денег на дозы, а не от мощностей заводов.",
      for_you:
        "Если вы следите за глобальным здравоохранением: снижение детской смертности на 21% — против 13% в пилотных программах более ранней вакцины RTS,S.",
      next: [
        {
          text: "Gavi попросит доноров о дополнительных деньгах, чтобы прививать и в остальных районах",
          horizon: "months",
          likelihood: "likely",
          who: "Дети в районах с высокой заболеваемостью",
        },
        {
          text: "Через два года прививки будут идти во всех районах высокого риска в 14 странах",
          horizon: "years",
          likelihood: "unlikely",
          who: "Семьи в эндемичных по малярии регионах",
        },
      ],
      why: "Малярия убивает около 600 тыс. человек в год, в основном африканских детей до пяти лет, поэтому снижение детской смертности на пятую часть при расширении прививок может означать десятки тысяч спасённых жизней ежегодно. Более 40 млн доз в год хватает примерно на 10 млн детей при схеме из четырёх доз, так что ограничение теперь — деньги на закупку и доставку.",
      facts:
        "Первые данные из 14 африканских стран, применяющих вакцину R21, показывают снижение смертности детей до пяти лет на 21% в районах, начавших прививать в 2024 году. Госпитализаций с тяжёлой малярией стало примерно на треть меньше.\n\nВОЗ говорит, что производство превышает 40 млн доз в год и ограничивает теперь финансирование, а не мощности.",
    },
  },
  {
    key: "glp1-generic",
    topics: ["health", "business"],
    countries: ["IN", "CA"],
    significance: 57,
    sources: [
      src("STAT", "statnews.com", "/2026/12/09/semaglutide-generics-canada-india/"),
      src("Fierce Pharma", "fiercepharma.com", "/pharma/generic-semaglutide-launch"),
    ],
    en: {
      headline: "First generic semaglutide reaches pharmacies in India and Canada",
      bottom_line:
        "Generic semaglutide, the drug in Ozempic and Wegovy, now sells in India and Canada from about a fifth of the brand price. Cost, a main barrier to treatment there, just dropped sharply.",
      for_you:
        "If you take a GLP-1 drug: doctors' groups urge buying generics from regulated pharmacies, not unregulated online sellers, where fakes have circulated.",
      next: [
        {
          text: "Novo Nordisk cuts its own semaglutide prices in both countries to hold market share",
          horizon: "months",
          likelihood: "likely",
          who: "Patients paying for GLP-1 drugs",
        },
        {
          text: "US patients start ordering Canadian generics, drawing FDA warnings about imports",
          horizon: "months",
          likelihood: "possible",
          who: "US patients on GLP-1 drugs",
        },
      ],
      why: "Branded semaglutide has cost hundreds of dollars a month, which kept it out of reach for most people with obesity or type 2 diabetes outside rich-country insurance plans. At a fifth of the price, the same budget buys five times as many months of treatment, which matters most for public health systems and people paying out of pocket.",
      facts:
        "Several drugmakers launched copies of the weight-loss and diabetes drug after its patents lapsed in both countries. Prices start at roughly a fifth of the branded product.\n\nDoctors' groups welcomed wider access but warned against buying the injections from unregulated online sellers.",
    },
    ru: {
      headline: "Первые дженерики семаглутида появились в аптеках Индии и Канады",
      bottom_line:
        "Дженерики семаглутида — действующего вещества «Оземпика» и «Вегови» — продаются в Индии и Канаде по цене от пятой части оригинала. Стоимость, одно из главных препятствий к лечению, там резко снизилась.",
      for_you:
        "Если вы принимаете препарат GLP-1: врачи советуют покупать дженерики в аптеках, а не у нелегальных онлайн-продавцов, через которых уже расходились подделки.",
      next: [
        {
          text: "Novo Nordisk снизит цены на свой семаглутид в обеих странах, чтобы удержать долю рынка",
          horizon: "months",
          likelihood: "likely",
          who: "Пациенты, оплачивающие GLP-1 сами",
        },
        {
          text: "Американцы начнут заказывать канадские дженерики, и FDA предупредит о рисках импорта",
          horizon: "months",
          likelihood: "possible",
          who: "Пациенты в США на GLP-1",
        },
      ],
      why: "Оригинальный семаглутид стоил сотни долларов в месяц, и для большинства людей с ожирением или диабетом 2-го типа без страховки богатых стран он был недоступен. При цене в пять раз ниже тот же бюджет покрывает впятеро больше месяцев лечения — важнее всего это для государственных систем здравоохранения и тех, кто платит из своего кармана.",
      facts:
        "Несколько фармкомпаний выпустили копии препарата от диабета и лишнего веса после истечения патентов в обеих странах. Цены начинаются примерно с пятой части стоимости оригинала.\n\nВрачебные ассоциации приветствуют доступность, но предупреждают против покупки уколов у нелегальных онлайн-продавцов.",
    },
  },
  {
    key: "black-sea-talks",
    topics: ["conflicts", "world", "politics"],
    countries: ["UA", "TR", "RU"],
    significance: 79,
    sources: [
      src("Kyiv Independent", "kyivindependent.com", "/black-sea-shipping-talks-istanbul/"),
      src("Al Jazeera", "aljazeera.com", "/news/2026/12/10/black-sea-talks-resume"),
      src("Deutsche Welle", "dw.com", "/en/black-sea-grain-talks/a-71240001"),
    ],
    en: {
      headline: "Talks on Black Sea shipping safety resume in Istanbul",
      bottom_line:
        "Turkey and the UN are mediating talks on guarantees for ships calling at Ukrainian ports. A deal would lock in gains already made: insurers say war-risk premiums have halved since spring, and Odesa's grain exports are near pre-war levels.",
      for_you:
        "Odesa's export route depends on it: written guarantees would make today's lower insurance costs harder to reverse.",
      next: [
        {
          text: "Written guarantees for merchant ships are agreed at a follow-up round",
          horizon: "weeks",
          likelihood: "possible",
          who: "Shipowners using Ukrainian ports",
        },
        {
          text: "Insurers cut war-risk premiums for Ukrainian ports again, lowering export costs",
          horizon: "months",
          likelihood: "possible",
          who: "Ukrainian grain exporters",
        },
      ],
      why: "War-risk premiums are an extra insurance charge on every voyage, paid in the end by whoever buys Ukrainian grain; halving them makes Ukraine's exports more competitive. Written guarantees would make that saving depend less on the war's week-to-week course.",
      facts:
        "Delegations met under Turkish and UN mediation to discuss guarantees for commercial vessels using Ukrainian ports. Turkey's foreign ministry described the first day as \"constructive\" but gave no details.\n\nInsurers say war-risk premiums for the route have fallen by half since the spring, and grain exports through Odesa are near pre-war levels.",
    },
    ru: {
      headline: "В Стамбуле возобновились переговоры о безопасности судоходства в Чёрном море",
      bottom_line:
        "Турция и ООН посредничают на переговорах о гарантиях для судов, заходящих в украинские порты. Сделка закрепила бы уже достигнутое: по словам страховщиков, премии за военный риск с весны снизились вдвое, а экспорт зерна через Одессу близок к довоенному.",
      for_you:
        "От этого зависит экспортный маршрут через Одессу: письменные гарантии помогут удержать страховку на нынешнем, более низком уровне.",
      next: [
        {
          text: "Письменные гарантии для торговых судов согласуют на следующем раунде",
          horizon: "weeks",
          likelihood: "possible",
          who: "Судовладельцы, работающие с Украиной",
        },
        {
          text: "Страховщики снова снизят премии за военный риск для украинских портов, удешевив экспорт",
          horizon: "months",
          likelihood: "possible",
          who: "Украинские экспортёры зерна",
        },
      ],
      why: "Премия за военный риск — дополнительная страховая плата за каждый рейс, которую в итоге оплачивает покупатель украинского зерна; её снижение вдвое делает украинский экспорт конкурентоспособнее. Письменные гарантии сделали бы эту экономию менее зависимой от того, как война идёт от недели к неделе.",
      facts:
        "Делегации встретились при посредничестве Турции и ООН, чтобы обсудить гарантии для торговых судов, заходящих в украинские порты. МИД Турции назвал первый день «конструктивным», не раскрыв подробностей.\n\nСтраховщики говорят, что премии за военный риск на маршруте с весны снизились вдвое, а экспорт зерна через Одессу близок к довоенному.",
    },
    update: {
      en: "On day two the sides agreed to set up a joint centre in Istanbul to monitor ships, Turkey said; binding guarantees were left for a January round, so insurers get a signal but no promise yet.",
      ru: "На второй день стороны договорились создать в Стамбуле совместный центр наблюдения за судами, сообщила Турция; обязывающие гарантии отложили до январского раунда, так что страховщики получили сигнал, но не обещание.",
    },
  },
  {
    key: "election-chile",
    topics: ["politics", "world"],
    countries: ["CL"],
    significance: 52,
    sources: [
      src("El País", "elpais.com", "/chile/2026-12-09/segunda-vuelta.html", "spa"),
      src("Americas Quarterly", "americasquarterly.org", "/article/chile-runoff-what-to-watch/"),
    ],
    en: {
      headline: "Chile heads to a presidential run-off with turnout at a record high",
      bottom_line:
        "Chile's presidential race goes to a 20 December run-off between two candidates split on pensions and lithium. The winner sets lithium policy in the world's second-largest producer of the metal, a key input for EV batteries.",
      for_you:
        "If you track battery supply chains: Chile has the world's largest lithium reserves, and the run-off decides on what terms they're developed.",
      next: [
        {
          text: "Turnout stays above 80% in the run-off under compulsory voting",
          horizon: "days",
          likelihood: "likely",
          who: "Chilean voters",
        },
        {
          text: "The winner, taking office in March, revises the state's role in new lithium projects",
          horizon: "months",
          likelihood: "possible",
          who: "Lithium miners and battery makers",
        },
      ],
      why: "Compulsory voting brought out 85% of voters, so the result reflects nearly the whole electorate rather than its most motivated part. The finalists' biggest differences, pensions and lithium, turn on how much of the country's savings and mineral wealth the state should control.",
      facts:
        "No candidate passed 50% in the first round, which drew 85% of voters under the country's restored compulsory voting. The two finalists differ most on pension reform and lithium policy.\n\nThe run-off is scheduled for 20 December.",
    },
    ru: {
      headline: "В Чили будет второй тур президентских выборов при рекордной явке",
      bottom_line:
        "Выборы президента Чили решатся во втором туре 20 декабря; финалисты сильнее всего расходятся в вопросах пенсий и лития. Победитель определит литиевую политику второго в мире производителя этого металла — ключевого сырья для батарей электромобилей.",
      for_you:
        "Если вы следите за цепочками поставок батарей: у Чили крупнейшие в мире запасы лития, и второй тур решит, на каких условиях их будут разрабатывать.",
      next: [
        {
          text: "Явка во втором туре при обязательном голосовании снова превысит 80%",
          horizon: "days",
          likelihood: "likely",
          who: "Избиратели Чили",
        },
        {
          text: "Победитель, вступив в должность в марте, пересмотрит роль государства в новых литиевых проектах",
          horizon: "months",
          likelihood: "possible",
          who: "Литиевые компании и производители батарей",
        },
      ],
      why: "Благодаря обязательному голосованию пришли 85% избирателей, так что итог отражает почти весь электорат, а не только самых активных. Главные разногласия финалистов — пенсии и литий — сводятся к тому, какую долю сбережений страны и её минеральных богатств должно контролировать государство.",
      facts:
        "Ни один кандидат не набрал 50% в первом туре, на который пришли 85% избирателей после возвращения обязательного голосования. Финалисты сильнее всего расходятся в пенсионной реформе и политике по литию.\n\nВторой тур назначен на 20 декабря.",
    },
  },
  {
    key: "court-privacy",
    topics: ["law", "technology", "society"],
    countries: ["EU", "DE"],
    significance: 58,
    sources: [
      src("Euractiv", "euractiv.com", "/section/data-privacy/news/cjeu-ruling-ad-tracking/"),
      src("Heise", "heise.de", "/news/EuGH-Urteil-Tracking-9876543.html", "deu"),
    ],
    en: {
      headline: "EU court rules that 'pay or consent' needs a real third option",
      bottom_line:
        "Platforms in the EU can no longer offer just two choices: pay, or be tracked for ads. They must add a free option with less-personalised ads, which will change the consent screens on the biggest social apps.",
      for_you:
        "If you use social apps in the EU: expect a third button on the consent screen, free and with less-targeted ads.",
      next: [
        {
          text: "National regulators restart the pay-or-consent investigations they had paused",
          horizon: "weeks",
          likelihood: "likely",
          who: "Large social media platforms",
        },
        {
          text: "Big platforms add a free, less-personalised option to their EU consent screens",
          horizon: "months",
          likelihood: "likely",
          who: "EU social media users",
        },
      ],
      why: "Until now, refusing tracking meant paying a subscription, so most users clicked 'accept'. A free option with less-personalised ads lets people say no without paying, which cuts the data platforms can use for targeting and the prices they can charge advertisers.",
      facts:
        "The Court of Justice said platforms that ask users to either pay or accept personalised ads must also offer a free version with less-personalised advertising. The case was brought by a German consumer group.\n\nRegulators in several countries had paused their own investigations pending the ruling.",
    },
    ru: {
      headline: "Суд ЕС постановил, что в схеме «плати или соглашайся» нужен третий вариант",
      bottom_line:
        "Платформы в ЕС больше не могут предлагать только два варианта — платить или соглашаться на слежку ради рекламы. Нужен третий, бесплатный, с менее персонализированной рекламой, и это изменит экраны согласия в крупнейших соцсетях.",
      for_you:
        "Если вы пользуетесь соцсетями в ЕС: на экране согласия появится третья кнопка — бесплатно и с менее таргетированной рекламой.",
      next: [
        {
          text: "Национальные регуляторы возобновят приостановленные расследования схемы «плати или соглашайся»",
          horizon: "weeks",
          likelihood: "likely",
          who: "Крупные социальные платформы",
        },
        {
          text: "Крупные платформы добавят на экраны согласия в ЕС бесплатный вариант с менее персональной рекламой",
          horizon: "months",
          likelihood: "likely",
          who: "Пользователи соцсетей в ЕС",
        },
      ],
      why: "До сих пор отказ от слежки означал платную подписку, поэтому большинство нажимали «принять». Бесплатный вариант с менее персонализированной рекламой позволяет отказаться, не платя, — у платформ становится меньше данных для таргетинга и ниже цены, которые можно брать с рекламодателей.",
      facts:
        "Суд Европейского союза указал: платформы, которые предлагают либо платить, либо согласиться на персональную рекламу, обязаны дать и бесплатную версию с менее персонализированной рекламой. Иск подала немецкая ассоциация потребителей.\n\nРегуляторы нескольких стран приостанавливали собственные расследования до этого решения.",
    },
  },
  {
    key: "four-day-school",
    topics: ["education", "society"],
    countries: ["PT"],
    significance: 38,
    sources: [
      src("Público", "publico.pt", "/2026/12/08/sociedade/semana-quatro-dias-escolas", "por"),
      src("Euronews", "euronews.com", "/2026/12/08/portugal-four-day-school-week-trial"),
    ],
    en: {
      headline: "Portugal's four-day school week trial shows no drop in test scores",
      bottom_line:
        "Sixty Portuguese secondary schools moved to four longer days with no drop in maths or reading, and absences fell 12%. The trial makes a shorter week a realistic option rather than a gamble on results.",
      for_you:
        "If you're a parent: the change at home is a weekday with no regular classes, which some families will need to cover.",
      next: [
        {
          text: "The ministry lets more schools opt in from the next school year",
          horizon: "months",
          likelihood: "likely",
          who: "Portuguese secondary schools",
        },
      ],
      why: "The main fear about shorter weeks is that pupils learn less, and some US districts that tried them saw small drops in scores. Here, across 60 schools, maths and reading held steady while absences fell 12%, so the trade-off looks better than feared.",
      facts:
        "An evaluation of 60 secondary schools that moved to four longer days found maths and reading results unchanged, while absences fell by 12%. Teachers reported using the fifth day for planning and tutoring.\n\nThe education ministry will decide in March whether to let more schools opt in.",
    },
    ru: {
      headline: "Эксперимент с четырёхдневной учебной неделей в Португалии не снизил оценки",
      bottom_line:
        "Шестьдесят португальских средних школ перешли на четыре удлинённых дня без потерь в математике и чтении, а пропусков стало на 12% меньше. После эксперимента короткая неделя выглядит реальным вариантом, а не рискованной ставкой на оценки.",
      for_you:
        "Если у вас дети-школьники: дома главное изменение — будний день без обычных уроков, и некоторым семьям придётся решать, с кем оставить ребёнка.",
      next: [
        {
          text: "Министерство разрешит переход другим школам со следующего учебного года",
          horizon: "months",
          likelihood: "likely",
          who: "Средние школы Португалии",
        },
      ],
      why: "Главное опасение насчёт короткой недели — что дети станут хуже учиться, и в некоторых округах США, попробовавших её, оценки немного снизились. Здесь в 60 школах результаты по математике и чтению не изменились, а пропусков стало на 12% меньше, так что компромисс выглядит лучше, чем боялись.",
      facts:
        "Оценка 60 средних школ, перешедших на четыре удлинённых дня, показала неизменные результаты по математике и чтению, а пропусков стало на 12% меньше. Учителя используют пятый день для подготовки и занятий с отстающими.\n\nМинистерство образования в марте решит, разрешить ли переход другим школам.",
    },
  },
  {
    key: "museum-return",
    topics: ["culture", "world"],
    countries: ["NG", "DE"],
    significance: 41,
    sources: [
      src("The Art Newspaper", "theartnewspaper.com", "/2026/12/09/benin-bronzes-return-final-group"),
      src("Deutsche Welle", "dw.com", "/en/benin-bronzes-final-return/a-71219990"),
    ],
    en: {
      headline: "Germany returns its last Benin Bronzes to Nigeria",
      bottom_line:
        "Germany has returned the last of its Benin Bronzes, completing a 2022 deal. Nigeria now owns them all and chose to lend some back, a model other museums holding looted art are watching.",
      for_you:
        "If you follow restitution: Germany's approach, ownership first and loans back on request, is now the reference point for other museums.",
      next: [],
      why: "Germany transferred ownership, not just objects, so Nigeria decides where each piece is shown, including on loan in Berlin and Hamburg. The British Museum holds the largest collection, more than 900 pieces, but a 1963 law bars it from giving objects away, so pressure shifts to London.",
      facts:
        "The final 88 objects held by German museums arrived in Benin City, completing a transfer agreed in 2022. They will be displayed at the new Edo Museum of West African Art when its first wing opens next year.\n\nSeveral pieces stay in Berlin and Hamburg on long-term loan at Nigeria's request.",
    },
    ru: {
      headline: "Германия вернула Нигерии последние бенинские бронзы",
      bottom_line:
        "Германия вернула последние бенинские бронзы, завершив сделку 2022 года. Теперь все они принадлежат Нигерии, а часть она сама оставила в Германии в аренду — за этой моделью следят другие музеи с ценностями колониальной эпохи.",
      for_you:
        "Если вы следите за реституцией: немецкий подход — сначала право собственности, потом аренда по просьбе владельца — теперь образец для других музеев.",
      next: [],
      why: "Германия передала право собственности, а не только сами предметы, поэтому Нигерия решает, где показывать каждый из них, в том числе в Берлине и Гамбурге. Крупнейшая коллекция — более 900 предметов — у Британского музея, но закон 1963 года запрещает ему передавать экспонаты насовсем, так что давление смещается на Лондон.",
      facts:
        "Последние 88 предметов из немецких музеев прибыли в Бенин-Сити, завершив передачу, о которой договорились в 2022 году. Их покажут в новом Музее западноафриканского искусства Эдо, когда в следующем году откроется его первое крыло.\n\nНесколько предметов по просьбе Нигерии остаются в Берлине и Гамбурге в долгосрочной аренде.",
    },
  },
  {
    key: "streaming-merger",
    topics: ["entertainment", "business"],
    countries: ["US"],
    significance: 50,
    sources: [
      src("Variety", "variety.com", "/2026/biz/news/streaming-merger-approved-1236012345/"),
      src("The Hollywood Reporter", "hollywoodreporter.com", "/business/digital/streaming-deal-closes/"),
    ],
    en: {
      headline: "Two mid-size streamers complete their merger and cut the combined price",
      bottom_line:
        "Two streamers have merged and will charge $11.99 a month from January, less than either did alone. Scale lets them spread content costs over more subscribers, so here consolidation is cutting prices instead of raising them.",
      for_you:
        "If you subscribe to either service: you'll be moved over automatically and pay less, but keep both apps until they merge in spring.",
      next: [
        {
          text: "Larger rivals hold their prices rather than match the cut",
          horizon: "months",
          likelihood: "likely",
          who: "US streaming subscribers",
        },
        {
          text: "Some titles leave the combined library as overlapping licences expire",
          horizon: "months",
          likelihood: "possible",
          who: "Subscribers of both services",
        },
      ],
      why: "Streaming costs are mostly fixed, since a licence or a new series costs the same whether 5 or 10 million people watch, so more subscribers means a lower cost per viewer. With about 14,000 titles, the fourth-largest catalogue in the US, the merged service can now compete with bigger rivals on choice as well as price.",
      facts:
        "The combined service launches in January at $11.99 a month, below what either charged alone. Its library of about 14,000 titles makes it the fourth-largest catalogue in the US.\n\nExisting subscribers will be moved automatically; the apps merge in the spring.",
    },
    ru: {
      headline: "Два средних стриминга завершили слияние и снизили общую цену",
      bottom_line:
        "Два стриминга объединились и с января будут брать $11,99 в месяц — меньше, чем каждый брал по отдельности. Масштаб позволяет распределить расходы на контент между большим числом подписчиков, и здесь консолидация снижает цены, а не повышает.",
      for_you:
        "Если вы подписаны на один из сервисов: вас перенесут автоматически и подписка станет дешевле, но оба приложения понадобятся до весеннего объединения.",
      next: [
        {
          text: "Крупные конкуренты не станут снижать цены вслед за ними",
          horizon: "months",
          likelihood: "likely",
          who: "Подписчики стримингов в США",
        },
        {
          text: "Часть фильмов и сериалов уйдёт из общей библиотеки по мере истечения дублирующих лицензий",
          horizon: "months",
          likelihood: "possible",
          who: "Подписчики обоих сервисов",
        },
      ],
      why: "Расходы стриминга в основном постоянные: лицензия или новый сериал стоят одинаково, смотрят ли их 5 млн или 10 млн человек, поэтому чем больше подписчиков, тем ниже затраты на одного зрителя. Примерно 14 тыс. наименований — четвёртая по размеру библиотека в США, так что сервис может спорить с крупными конкурентами и выбором, и ценой.",
      facts:
        "Объединённый сервис запустится в январе за $11,99 в месяц — дешевле, чем каждый из них по отдельности. Библиотека примерно из 14 тыс. наименований станет четвёртой по размеру в США.\n\nПодписчиков перенесут автоматически, приложения объединят весной.",
    },
  },
  {
    key: "game-awards",
    topics: ["gaming", "entertainment"],
    countries: ["US", "PL"],
    significance: 44,
    sources: [
      src("Polygon", "polygon.com", "/game-awards-2026-winners-list"),
      src("Eurogamer", "eurogamer.net", "/the-game-awards-2026-results"),
    ],
    en: {
      headline: "A Polish studio's debut wins Game of the Year",
      bottom_line:
        "A 30-person Kraków studio's debut beat four big-budget sequels to Game of the Year after selling 3 million copies with no publisher. Without a publisher's cut, the studio keeps far more of each sale.",
      for_you: "For indie developers: it shows a small team can reach 3 million buyers without a publisher's marketing budget.",
      next: [],
      why: "Big-budget sequels can cost hundreds of millions of dollars and reach award lineups on marketing as much as quality. A self-published debut beating four of them shows that word of mouth on digital stores can now carry a small game to millions of players.",
      facts:
        "The narrative adventure from a 30-person team in Kraków beat four big-budget sequels at The Game Awards. It sold 3 million copies in its first two months without a publisher.\n\nThe studio announced a free expansion for the spring.",
    },
    ru: {
      headline: "Дебютная игра польской студии стала игрой года",
      bottom_line:
        "Дебют краковской студии из 30 человек обошёл четыре дорогих сиквела и стал игрой года, разойдясь тиражом 3 млн копий без издателя. Без доли издателя студия оставляет себе гораздо больше с каждой продажи.",
      for_you:
        "Для инди-разработчиков: это доказательство, что маленькая команда может найти 3 млн покупателей без маркетингового бюджета издателя.",
      next: [],
      why: "Дорогие сиквелы обходятся в сотни миллионов долларов и попадают в номинации благодаря маркетингу не меньше, чем качеству. Победа дебюта, выпущенного без издателя, над четырьмя такими играми показывает, что сарафанное радио в цифровых магазинах способно привести небольшую игру к миллионам игроков.",
      facts:
        "Сюжетное приключение команды из 30 человек из Кракова обошло четыре дорогих сиквела на The Game Awards. За первые два месяца игра разошлась тиражом 3 млн копий без издателя.\n\nСтудия анонсировала бесплатное дополнение на весну.",
    },
  },
  {
    key: "champions-league",
    topics: ["sports"],
    countries: ["ES", "DE"],
    significance: 47,
    sources: [
      src("ESPN", "espn.com", "/soccer/story/_/id/43123456/champions-league-matchday-6"),
      src("Marca", "marca.com", "/en/football/champions-league/2026/12/10/result.html", "spa"),
    ],
    en: {
      headline: "Late goal sends Leverkusen through as Champions League group stage ends",
      bottom_line:
        "A stoppage-time header in Madrid sent Leverkusen into the last 16 on goal difference, with six clubs level on points. The single-table format is producing the late drama it was designed for.",
      for_you: "",
      next: [
        {
          text: "UEFA cites the finish to defend the format against complaints about fixture overload",
          horizon: "weeks",
          likelihood: "possible",
          who: "Clubs and players' unions",
        },
      ],
      why: "In the new format all 36 clubs share one league table, so every goal on the final night can move several teams at once. With six clubs on equal points, goal difference decided who went straight through to the last 16.",
      facts:
        "A stoppage-time header in Madrid secured Bayer Leverkusen a place in the last 16 on goal difference. Six clubs finished on the same points in the new league table, the tightest finish since the format changed.\n\nThe draw for the knockout round is on Monday.",
    },
    ru: {
      headline: "Гол на последних минутах вывел «Байер» в плей-офф Лиги чемпионов",
      bottom_line:
        "Гол головой в добавленное время в Мадриде вывел «Байер» в 1/8 финала по разнице мячей: шесть клубов набрали одинаковое число очков. Формат единой таблицы даёт ту самую драму до последней минуты, ради которой его и вводили.",
      for_you: "",
      next: [
        {
          text: "УЕФА сошлётся на этот финиш, защищая формат от жалоб на перегруженный календарь",
          horizon: "weeks",
          likelihood: "possible",
          who: "Клубы и профсоюзы игроков",
        },
      ],
      why: "В новом формате все 36 клубов играют в одной общей таблице, и каждый гол в последний вечер может сдвинуть сразу несколько команд. Когда у шести клубов поровну очков, прямую путёвку в 1/8 финала решает разница мячей.",
      facts:
        "Удар головой в добавленное время в Мадриде принёс леверкузенскому «Байеру» место в 1/8 финала по разнице мячей. Шесть клубов набрали одинаковое число очков — самая плотная концовка с момента смены формата.\n\nЖеребьёвка плей-офф пройдёт в понедельник.",
    },
  },
  {
    key: "marathon-record",
    topics: ["sports", "health"],
    countries: ["KE", "ES"],
    significance: 42,
    sources: [
      src("Runner's World", "runnersworld.com", "/news/a62912345/valencia-marathon-record/"),
      src("ESPN", "espn.com", "/olympics/story/_/id/43120001/valencia-marathon"),
    ],
    en: {
      headline: "Kenyan runner breaks the women's marathon world record in Valencia",
      bottom_line:
        "A Kenyan runner cut 41 seconds from the women's marathon world record, finishing Valencia in 2:08:54. Ideal weather, a flat course and pacers to 35 km helped; it becomes official after routine drug tests.",
      for_you: "",
      next: [
        {
          text: "World Athletics ratifies 2:08:54 as the official world record",
          horizon: "months",
          likelihood: "likely",
          who: "Elite marathon runners",
        },
      ],
      why: "Pacers shield a runner from wind and hold an even rhythm, so running the last 7 km alone and still beating the record by 41 seconds shows how much she had left. The time becomes official only once World Athletics confirms she passed the drug tests taken on race day.",
      facts:
        "She finished in 2:08:54, taking 41 seconds off the previous mark on a cool, windless morning. Pacers ran with her to 35 km before she pulled away alone.\n\nWorld Athletics will ratify the record after standard drug testing.",
    },
    ru: {
      headline: "Кенийская бегунья побила мировой рекорд в марафоне в Валенсии",
      bottom_line:
        "Кенийская бегунья улучшила мировой рекорд в женском марафоне на 41 секунду, пробежав Валенсию за 2:08:54. Помогли идеальная погода, ровная трасса и пейсмейкеры до 35-го километра; официальным рекорд станет после стандартного допинг-контроля.",
      for_you: "",
      next: [
        {
          text: "World Athletics утвердит 2:08:54 как официальный мировой рекорд",
          horizon: "months",
          likelihood: "likely",
          who: "Элитные марафонцы",
        },
      ],
      why: "Пейсмейкеры закрывают от ветра и держат ровный темп, поэтому последние 7 км в одиночку с запасом в 41 секунду говорят о том, сколько сил у неё оставалось. Официальным время станет, только когда World Athletics подтвердит, что допинг-пробы, взятые в день забега, чистые.",
      facts:
        "Она финишировала за 2:08:54, улучшив прежний рекорд на 41 секунду прохладным безветренным утром. Пейсмейкеры вели её до 35-го километра, дальше она бежала одна.\n\nWorld Athletics утвердит рекорд после стандартного допинг-контроля.",
    },
  },
  {
    key: "ev-battery-price",
    topics: ["cars", "technology", "climate"],
    countries: ["CN", "EU"],
    significance: 53,
    sources: [
      src("Electrek", "electrek.co", "/2026/12/10/battery-pack-prices-fall/"),
      src("Autocar", "autocar.co.uk", "/car-news/industry-news/battery-costs-2026"),
    ],
    en: {
      headline: "Battery pack prices fall below $90 per kWh for the first time",
      bottom_line:
        "Battery packs now average $88 per kWh, down 14% in a year on cheap Chinese LFP cells. Since the battery is an EV's costliest part, analysts expect price parity with petrol cars in Europe by 2028.",
      for_you:
        "If you're buying a car in 2027–28: mid-size EVs in Europe should near petrol sticker prices, and home charging usually costs less than fuel.",
      next: [
        {
          text: "European carmakers announce more electric models under €25,000 for 2027",
          horizon: "months",
          likelihood: "likely",
          who: "European car buyers",
        },
        {
          text: "The US cuts tariffs on Chinese battery cells to close its price gap",
          horizon: "months",
          likelihood: "unlikely",
          who: "US car buyers",
        },
      ],
      why: "The battery is the most expensive part of an electric car, so a 14% drop in pack prices takes roughly $860 off a typical 60 kWh pack in a year. LFP cells, made mostly in China, need no nickel or cobalt, which makes them cheaper; US tariffs on them keep American pack prices about 30% higher.",
      facts:
        "BloombergNEF's annual survey found average lithium-ion pack prices dropped 14% this year to $88 per kilowatt-hour, driven by cheaper LFP cells from China. At that level, analysts expect mid-size electric cars to match petrol models on sticker price in Europe by 2028.\n\nPrices in the US remain about 30% higher because of tariffs.",
    },
    ru: {
      headline: "Цены на батарейные блоки впервые опустились ниже $90 за кВт·ч",
      bottom_line:
        "Средняя цена батарейного блока опустилась до $88 за кВт·ч — на 14% за год — благодаря дешёвым китайским ячейкам LFP. Батарея — самая дорогая часть электромобиля, поэтому аналитики ждут, что в Европе электромобили сравняются по цене с бензиновыми к 2028 году.",
      for_you:
        "Если вы собираетесь покупать машину в 2027–2028 годах: электромобили среднего класса в Европе приблизятся по цене к бензиновым, а зарядка дома обычно дешевле топлива.",
      next: [
        {
          text: "Европейские автопроизводители анонсируют больше электромобилей дешевле 25 тыс. евро на 2027 год",
          horizon: "months",
          likelihood: "likely",
          who: "Покупатели автомобилей в Европе",
        },
        {
          text: "США снизят пошлины на китайские аккумуляторные ячейки, чтобы сократить разрыв в ценах",
          horizon: "months",
          likelihood: "unlikely",
          who: "Покупатели автомобилей в США",
        },
      ],
      why: "Батарея — самая дорогая часть электромобиля, и снижение цен на 14% удешевляет типичный блок на 60 кВт·ч примерно на $860 за год. Ячейки LFP, которые делают в основном в Китае, обходятся без никеля и кобальта и потому дешевле, а пошлины США на них держат американские цены примерно на 30% выше.",
      facts:
        "Ежегодный обзор BloombergNEF показал, что средняя цена литий-ионных блоков за год упала на 14%, до $88 за киловатт-час, — благодаря дешёвым китайским ячейкам LFP. На таком уровне электромобили среднего класса в Европе сравняются по цене с бензиновыми к 2028 году.\n\nВ США цены из-за пошлин остаются примерно на 30% выше.",
    },
  },
  {
    key: "night-trains",
    topics: ["travel", "climate"],
    countries: ["AT", "IT", "DE"],
    significance: 36,
    sources: [
      src("Euronews", "euronews.com", "/travel/2026/12/09/new-night-train-routes"),
      src("Lonely Planet", "lonelyplanet.com", "/news/europe-night-trains-winter-2026"),
    ],
    en: {
      headline: "New night trains link Berlin, Vienna and Rome from this weekend",
      bottom_line:
        "From this weekend a nightly sleeper links Berlin and Rome via Munich, and Vienna gets three weekly trains to Venice. With demand up 18% on existing routes, overnight rail is becoming a real substitute for short-haul flights.",
      for_you:
        "If you fly Berlin–Rome or Vienna–Venice: a private cabin with shower from €129 replaces both the flight and a hotel night.",
      next: [
        {
          text: "Sleeper cabins on the Berlin–Rome train sell out for the Easter holidays",
          horizon: "weeks",
          likelihood: "likely",
          who: "Travellers between Germany and Italy",
        },
        {
          text: "Other operators announce new night routes for the 2027 summer timetable",
          horizon: "months",
          likelihood: "possible",
          who: "European rail travellers",
        },
      ],
      why: "A sleeper replaces a flight and a hotel night and arrives in the city centre, which is why routes of up to about 1,500 km, like Berlin–Rome, compete best with flying. Demand up 18% shows travellers want it; the limit is sleeper carriages, which take years to order and build.",
      facts:
        "Austrian Railways' winter timetable adds a nightly Berlin–Rome service via Munich, plus three trains a week from Vienna to Venice. Sleeper cabins with a private shower start at €129.\n\nOperators say demand on existing routes is up 18% on last year.",
    },
    ru: {
      headline: "Новые ночные поезда свяжут Берлин, Вену и Рим с этих выходных",
      bottom_line:
        "С этих выходных Берлин и Рим через Мюнхен связывает ежедневный ночной поезд, а из Вены трижды в неделю ходит поезд в Венецию. Спрос на существующих маршрутах вырос на 18%, и ночные поезда становятся реальной заменой коротким перелётам.",
      for_you: "Если вы летаете Берлин — Рим или Вена — Венеция: купе с душем от €129 заменяет и перелёт, и ночь в отеле.",
      next: [
        {
          text: "Купе в поезде Берлин — Рим раскупят на пасхальные каникулы",
          horizon: "weeks",
          likelihood: "likely",
          who: "Путешественники между Германией и Италией",
        },
        {
          text: "Другие перевозчики объявят новые ночные маршруты в летнем расписании 2027 года",
          horizon: "months",
          likelihood: "possible",
          who: "Железнодорожные пассажиры Европы",
        },
      ],
      why: "Ночной поезд заменяет перелёт и ночь в отеле и прибывает в центр города, поэтому лучше всего с самолётом конкурируют маршруты примерно до 1500 км, как Берлин — Рим. Рост спроса на 18% показывает, что пассажиры этого хотят; ограничение — спальные вагоны, заказ и постройка которых занимают годы.",
      facts:
        "Зимнее расписание Австрийских железных дорог добавляет ежедневный ночной поезд Берлин — Рим через Мюнхен и три рейса в неделю из Вены в Венецию. Купе с собственным душем — от €129.\n\nПеревозчики говорят, что спрос на существующих маршрутах вырос на 18% за год.",
    },
    update: {
      en: "In its first week the Berlin–Rome train sold nearly all its sleeper cabins for the Christmas period, Austrian Railways says, and it will add a second sleeping car from mid-January.",
      ru: "За первую неделю в поезде Берлин — Рим раскупили почти все купе на рождественские дни, сообщают Австрийские железные дороги; с середины января к составу добавят второй спальный вагон.",
    },
  },
  {
    key: "cocoa-prices",
    topics: ["food", "markets"],
    countries: ["CI", "GH"],
    significance: 40,
    sources: [
      src("Bloomberg", "bloomberg.com", "/news/articles/2026-12-08/cocoa-prices-fall"),
      src("Eater", "eater.com", "/2026/12/8/chocolate-prices-holiday"),
    ],
    en: {
      headline: "Cocoa prices halve from their peak as West African harvests recover",
      bottom_line:
        "Cocoa has fallen below $5,000 a tonne, half its peak, as better weather revived West African harvests. It is still about twice the pre-2023 norm, and makers say chocolate prices won't follow until late next year.",
      for_you:
        "If you buy chocolate or bake with cocoa: shop prices lag bean prices by about a year, because makers buy cocoa months ahead.",
      next: [
        {
          text: "Big chocolate makers keep shelf prices high through Easter 2027 despite cheaper beans",
          horizon: "months",
          likelihood: "likely",
          who: "Chocolate shoppers",
        },
        {
          text: "Ivory Coast and Ghana lower the guaranteed price paid to farmers next season",
          horizon: "months",
          likelihood: "possible",
          who: "West African cocoa farmers",
        },
      ],
      why: "Chocolate makers lock in cocoa months or a year ahead through futures, so the beans in today's bars were bought near the peak. Lower prices also cut farmers' income just as many ageing trees need replacing, which could set up the next shortage.",
      facts:
        "Futures in New York dropped below $5,000 a tonne after better weather lifted crops in Ivory Coast and Ghana. Chocolate makers say lower bean prices will take until late next year to reach store shelves.\n\nFarmers' groups warn the drop may slow replanting of ageing trees.",
    },
    ru: {
      headline: "Какао подешевело вдвое от пика после восстановления урожая в Западной Африке",
      bottom_line:
        "Хорошая погода восстановила урожай в Западной Африке, и какао подешевело ниже $5000 за тонну — вдвое ниже пика. Это всё ещё в два раза дороже, чем до 2023 года, а шоколад, по словам производителей, подешевеет не раньше конца следующего года.",
      for_you:
        "Если вы покупаете шоколад или печёте с какао: магазинные цены отстают от биржевых примерно на год — производители закупают бобы на месяцы вперёд.",
      next: [
        {
          text: "Крупные производители шоколада сохранят высокие цены до Пасхи 2027 года, несмотря на дешёвые бобы",
          horizon: "months",
          likelihood: "likely",
          who: "Покупатели шоколада",
        },
        {
          text: "Кот-д'Ивуар и Гана снизят гарантированную закупочную цену для фермеров в следующем сезоне",
          horizon: "months",
          likelihood: "possible",
          who: "Фермеры Западной Африки",
        },
      ],
      why: "Производители шоколада фиксируют цену какао на месяцы или год вперёд через фьючерсы, поэтому бобы в сегодняшних плитках куплены почти на пике. А низкие цены урезают доходы фермеров как раз тогда, когда многие старые деревья пора менять, и это может подготовить следующий дефицит.",
      facts:
        "Фьючерсы в Нью-Йорке опустились ниже $5000 за тонну: хорошая погода улучшила урожай в Кот-д'Ивуаре и Гане. Производители шоколада говорят, что до полок магазинов снижение дойдёт лишь к концу следующего года.\n\nФермерские объединения предупреждают, что падение цен может замедлить замену старых деревьев.",
    },
  },
  {
    key: "stablecoin-rules",
    topics: ["crypto", "law", "markets"],
    countries: ["GB"],
    significance: 46,
    sources: [
      src("CoinDesk", "coindesk.com", "/policy/2026/12/10/uk-stablecoin-regime/"),
      src("Financial Times", "ft.com", "/content/uk-stablecoin-rules-final"),
    ],
    en: {
      headline: "UK publishes final rules for stablecoins used in payments",
      bottom_line:
        "UK rules for pound stablecoins require at least 60% of reserves held at the Bank of England, so most backing stays safe if an issuer fails. Two high-street banks plan to issue them from October 2027.",
      for_you:
        "If you use crypto for payments: a bank-issued pound token would be regulated like payment money, not like a speculative crypto asset.",
      next: [
        {
          text: "More UK banks and payment firms announce sterling tokens before the regime starts",
          horizon: "months",
          likelihood: "likely",
          who: "UK banks and payment firms",
        },
        {
          text: "Sterling stablecoins take a noticeable share of UK shop payments by 2028",
          horizon: "years",
          likelihood: "unlikely",
          who: "UK shoppers and retailers",
        },
      ],
      why: "A stablecoin is only as safe as the assets behind it; holding at least 60% as central bank deposits means most of the backing can't lose value or be frozen in a crisis. That safety lets high-street banks put their names on tokens, which could move them from crypto trading into everyday payments.",
      facts:
        "The Bank of England and the FCA set reserve, redemption and disclosure requirements for sterling stablecoins, with issuers holding at least 60% of backing assets as central bank deposits. The regime starts in October 2027.\n\nTwo high-street banks said they plan to issue tokens under the rules.",
    },
    ru: {
      headline: "Великобритания утвердила правила для платёжных стейблкоинов",
      bottom_line:
        "По британским правилам не менее 60% резервов стейблкоинов в фунтах должно лежать в Банке Англии, так что большая часть обеспечения уцелеет даже при крахе эмитента. Два крупных банка собираются выпускать такие токены с октября 2027 года.",
      for_you:
        "Если вы платите криптовалютой: банковский токен в фунтах будут регулировать как платёжные деньги, а не как спекулятивный криптоактив.",
      next: [
        {
          text: "Другие британские банки и платёжные компании объявят о своих токенах в фунтах до старта режима",
          horizon: "months",
          likelihood: "likely",
          who: "Банки и платёжные компании Британии",
        },
        {
          text: "К 2028 году стейблкоины в фунтах займут заметную долю платежей в британских магазинах",
          horizon: "years",
          likelihood: "unlikely",
          who: "Покупатели и магазины в Британии",
        },
      ],
      why: "Стейблкоин надёжен ровно настолько, насколько надёжны активы за ним; если не менее 60% лежит на счетах центробанка, большая часть обеспечения не обесценится и не будет заморожена в кризис. Такая надёжность позволяет крупным банкам ставить своё имя на токены, а это может перенести их из криптоторговли в повседневные платежи.",
      facts:
        "Банк Англии и FCA установили требования к резервам, погашению и раскрытию информации для стейблкоинов в фунтах: не менее 60% обеспечения эмитенты должны держать на счетах центробанка. Режим заработает в октябре 2027 года.\n\nДва крупных банка заявили, что планируют выпускать токены по новым правилам.",
    },
  },
];

/** A card for a custom interest ("Formula 1"), when no catalog story matches it. */
export function customStoryCopy(label: string, round: number): { en: Copy; ru: Copy; sources: Source[] } {
  const q = encodeURIComponent(label);
  const sources: Source[] = [
    { name: "Wikipedia", domain: "en.wikipedia.org", url: `https://en.wikipedia.org/w/index.php?search=${q}`, lang: "eng" },
    { name: "Hacker News", domain: "news.ycombinator.com", url: `https://hn.algolia.com/?q=${q}`, lang: "eng" },
  ];
  if (round % 2 === 0) {
    return {
      sources,
      en: {
        headline: `${label}: the week's developments in one place`,
        bottom_line: `Several outlets covered ${label} in the past day. Glyphier has grouped their reports into one story; the details are in the sources below.`,
        for_you: `You asked Glyphier to follow ${label}.`,
        next: [],
        why: "Reports from different outlets about the same development are merged, so you see it once instead of several times. As more sources confirm details, this story will be updated.",
        facts: `Several outlets reported on ${label} over the past day. Glyphier grouped the coverage into one story and will keep following it as it develops.\n\nOpen the sources below for the full reporting.`,
      },
      ru: {
        headline: `${label}: главное за неделю в одном месте`,
        bottom_line: `За последние сутки о теме «${label}» написали несколько изданий. Glyphier собрал их публикации в одну историю; подробности — в источниках ниже.`,
        for_you: `Вы попросили Glyphier следить за темой «${label}».`,
        next: [],
        why: "Сообщения разных изданий об одном и том же событии объединяются, чтобы вы видели его один раз, а не несколько. По мере того как источники подтверждают детали, история будет обновляться.",
        facts: `За последние сутки о теме «${label}» написали несколько изданий. Glyphier собрал публикации в одну историю и продолжит следить за ней.\n\nПодробности — в источниках ниже.`,
      },
    };
  }
  return {
    sources,
    en: {
      headline: `What's changing in ${label}, and why now`,
      bottom_line: `New reporting on ${label} points to a shift worth knowing about. The details are still coming in; Glyphier will update this story as more sources confirm them.`,
      for_you: `It matches your interest in ${label}.`,
      next: [],
      why: "Glyphier only states what its sources report, so this card stays brief until more outlets confirm the specifics. The linked sources have the full reporting.",
      facts: `New reporting on ${label} points to a shift worth knowing about. Glyphier will flag follow-ups as soon as more sources confirm the details.\n\nThe linked sources have the specifics.`,
    },
    ru: {
      headline: `Что меняется в теме «${label}» и почему сейчас`,
      bottom_line: `Новые публикации о теме «${label}» указывают на заметный сдвиг. Детали ещё уточняются; Glyphier дополнит историю, когда их подтвердят другие источники.`,
      for_you: `Это совпадает с вашим интересом «${label}».`,
      next: [],
      why: "Glyphier пересказывает только то, что сообщают источники, поэтому, пока другие издания не подтвердят подробности, карточка остаётся короткой. Полные материалы — по ссылкам.",
      facts: `Новые публикации о теме «${label}» указывают на заметный сдвиг. Glyphier сообщит о продолжении, как только детали подтвердят другие источники.\n\nПодробности — по ссылкам.`,
    },
  };
}
