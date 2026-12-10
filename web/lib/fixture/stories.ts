import type { Source } from "@/lib/api-types";

/**
 * Sample stories for fixture mode: plausible, neutral, written for local development and
 * e2e only. Sources are real-looking publishers outside the PLAN.md deny-list.
 */
export type Copy = { headline: string; body: string; focus: string };

export type SampleStory = {
  key: string;
  topics: string[];
  countries: string[];
  significance: number;
  sources: Source[];
  en: Copy;
  ru: Copy;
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
      body: "The European Commission's AI Office published the final code of practice that tells makers of large AI models how to comply with the AI Act. Signatories commit to documenting training data, testing for systemic risks and reporting serious incidents within 15 days.\n\nCompanies that don't sign must prove compliance another way, and fines for the largest providers can reach 3% of global turnover from August 2027.",
      focus: "You follow AI policy: this is the document every model sold in Europe will be measured against.",
    },
    ru: {
      headline: "ЕС утвердил свод правил для универсальных ИИ-моделей",
      body: "Офис по ИИ Еврокомиссии опубликовал итоговый кодекс практик — инструкцию, как разработчикам крупных моделей соблюдать AI Act. Подписавшие обязуются документировать обучающие данные, проверять модели на системные риски и сообщать о серьёзных инцидентах в течение 15 дней.\n\nТем, кто не подпишет, придётся доказывать соответствие иначе. Штрафы для крупнейших поставщиков с августа 2027 года достигнут 3% мировой выручки.",
      focus: "Вы следите за регулированием ИИ: по этому документу будут оценивать каждую модель на европейском рынке.",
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
      headline: "Paris lab releases an open-weights model that runs on a single laptop GPU",
      body: "Mistral released a 24-billion-parameter reasoning model under the Apache 2.0 licence. Independent benchmarks put it within a few points of last year's leading closed models on coding and maths, while fitting in 16 GB of memory when quantised.\n\nThe weights are free to download, and the company says enterprise revenue, not licensing, pays for the research.",
      focus: "You follow AI and startups: capable models you can run yourself keep lowering the cost of building on AI.",
    },
    ru: {
      headline: "Парижская лаборатория выпустила открытую модель, которая работает на ноутбучной видеокарте",
      body: "Mistral опубликовала модель на 24 млрд параметров с режимом рассуждений под лицензией Apache 2.0. По независимым тестам она отстаёт от прошлогодних закрытых лидеров в программировании и математике всего на несколько пунктов, а после квантования помещается в 16 ГБ памяти.\n\nВеса можно скачать бесплатно; компания говорит, что исследования окупает корпоративная выручка, а не лицензии.",
      focus: "Вы следите за ИИ и стартапами: сильные модели, которые можно запустить у себя, продолжают удешевлять разработку.",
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
      body: "The Dutch government widened the list of lithography and deposition machines that need an export licence, aligning its rules with the latest US controls. ASML said the change affects a small share of its 2027 orders and kept its revenue forecast.\n\nAnalysts expect Chinese fabs to accelerate purchases of domestic equipment in response.",
      focus: "You follow technology and business: equipment rules shape where the next generation of chips gets made.",
    },
    ru: {
      headline: "Нидерланды ужесточили экспорт оборудования для производства чипов",
      body: "Правительство Нидерландов расширило список литографических и напылительных установок, для вывоза которых нужна лицензия, и выровняло правила с последними ограничениями США. ASML заявила, что изменения затронут небольшую часть заказов на 2027 год, и сохранила прогноз выручки.\n\nАналитики ожидают, что китайские фабрики в ответ ускорят закупки отечественного оборудования.",
      focus: "Вы следите за технологиями и бизнесом: правила для оборудования решают, где будут делать следующее поколение чипов.",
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
      body: "Engineers at the Culham campus sustained a high-confinement plasma for just over nine minutes, more than tripling the facility's previous record. The run used new tungsten wall tiles that shed heat without contaminating the plasma.\n\nThe team stresses that the machine still consumes far more energy than it produces; the result matters for the materials future power plants will need.",
      focus: "You follow science and energy: longer stable runs are the unglamorous step fusion power plants depend on.",
    },
    ru: {
      headline: "Британский токамак удерживал плазму рекордные 9 минут",
      body: "Инженеры кампуса Калэм удерживали плазму в режиме высокого удержания чуть больше девяти минут — втрое дольше прежнего рекорда установки. Помог новый вольфрамовый слой стенок, который отводит тепло, не загрязняя плазму.\n\nКоманда подчёркивает: установка по-прежнему тратит намного больше энергии, чем производит. Результат важен для материалов будущих электростанций.",
      focus: "Вы следите за наукой и энергетикой: долгие стабильные запуски — незаметный, но необходимый шаг к термоядерным станциям.",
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
      headline: "ESA picks a landing site near the lunar south pole for its cargo lander",
      body: "The European Space Agency chose a ridge near Shackleton crater for the first Argonaut cargo mission, planned for 2031. The site gets near-continuous sunlight for solar power and sits a few kilometres from permanently shadowed craters that may hold water ice.\n\nArgonaut is designed to deliver up to 1.5 tonnes of equipment, from rovers to radio telescopes.",
      focus: "You follow space: this is Europe's first independent ride to the Moon's surface.",
    },
    ru: {
      headline: "ЕКА выбрало место посадки у южного полюса Луны для грузового модуля",
      body: "Европейское космическое агентство выбрало хребет у кратера Шеклтон для первой миссии грузового модуля Argonaut, запланированной на 2031 год. Солнце там светит почти непрерывно, а в нескольких километрах — вечно затенённые кратеры, где может быть водяной лёд.\n\nArgonaut рассчитан на доставку до 1,5 тонны грузов — от луноходов до радиотелескопов.",
      focus: "Вы следите за космосом: это первая самостоятельная дорога Европы на поверхность Луны.",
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
      body: "SpaceX docked two Starship vehicles in low Earth orbit and moved about 40 tonnes of liquid oxygen between them. The company said the transfer ran at the planned rate, with boil-off losses lower than modelled.\n\nOrbital refuelling is the main open step before a Starship can carry NASA astronauts to the lunar surface.",
      focus: "You follow space: refuelling in orbit decides the timeline of the next crewed Moon landing.",
    },
    ru: {
      headline: "Два корабля Starship впервые перекачали топливо на орбите",
      body: "SpaceX состыковала два корабля Starship на низкой околоземной орбите и перекачала между ними около 40 тонн жидкого кислорода. По словам компании, перекачка шла с расчётной скоростью, а потери на испарение оказались ниже модели.\n\nДозаправка на орбите — главный нерешённый шаг перед тем, как Starship сможет доставить астронавтов NASA на Луну.",
      focus: "Вы следите за космосом: от дозаправки на орбите зависят сроки следующей высадки людей на Луну.",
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
      body: "The European Central Bank kept its deposit rate at 2% for a fourth straight meeting. New staff projections see inflation at 1.9% next year and growth of 1.2%, close to the bank's comfort zone.\n\nThe euro edged higher after President Lagarde said the bar for another cut was \"high\".",
      focus: "You follow markets: stable euro rates set the tone for mortgages and savings across the eurozone.",
    },
    ru: {
      headline: "ЕЦБ сохранил ставку на уровне 2% и намекнул на долгую паузу",
      body: "Европейский центральный банк четвёртое заседание подряд оставил депозитную ставку на уровне 2%. Новые прогнозы предполагают инфляцию 1,9% и рост экономики 1,2% в следующем году — близко к целевым ориентирам.\n\nЕвро немного подорожал после слов Кристин Лагард о том, что планка для нового снижения «высока».",
      focus: "Вы следите за рынками: стабильные ставки по евро задают тон ипотеке и вкладам по всей еврозоне.",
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
      body: "The producer group agreed to keep 2.2 million barrels a day of voluntary cuts in place until the end of June. Brent crude rose 2% to $68 a barrel on the news.\n\nDelegates cited softer demand in China and rising supply from Brazil and Guyana.",
      focus: "You follow energy markets: oil prices feed straight into fuel and transport costs.",
    },
    ru: {
      headline: "ОПЕК+ продлила сокращение добычи на второй квартал",
      body: "Альянс договорился сохранить добровольное сокращение добычи на 2,2 млн баррелей в сутки до конца июня. Нефть Brent подорожала на 2%, до $68 за баррель.\n\nДелегаты сослались на слабеющий спрос в Китае и растущие поставки из Бразилии и Гайаны.",
      focus: "Вы следите за энергетическими рынками: цены на нефть сразу отражаются на топливе и перевозках.",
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
      body: "Kyiv-founded Dronestack closed a Series B led by a Silicon Valley fund, with participation from two European logistics groups. Its robots pick items from standard warehouse shelves without retrofitting, and are already running at 40 sites.\n\nThe company will keep its engineering team of 180 in Ukraine and open an office in Rotterdam.",
      focus: "You follow startups in Ukraine: it's one of the largest rounds for a Ukrainian hardware company this year.",
    },
    ru: {
      headline: "Украинский робототехнический стартап привлёк $60 млн на автоматизацию складов",
      body: "Основанная в Киеве Dronestack закрыла раунд серии B во главе с фондом из Кремниевой долины при участии двух европейских логистических групп. Её роботы собирают заказы с обычных складских стеллажей без переоборудования и уже работают на 40 площадках.\n\nИнженерная команда из 180 человек останется в Украине, а в Роттердаме откроется офис.",
      focus: "Вы следите за стартапами Украины: это один из крупнейших раундов для украинской hardware-компании в этом году.",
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
      body: "The Tropical Forests Forever Facility paid out $380 million to countries that kept deforestation below agreed levels, with Brazil, Colombia and Indonesia receiving the largest shares. Payments are calculated from satellite data at $4 per hectare of standing forest.\n\nAt least 20% of each payment must go to Indigenous and local communities.",
      focus: "You follow climate: paying for forests left standing is a new model the world is watching.",
    },
    ru: {
      headline: "Фонд тропических лесов сделал первые выплаты 11 странам",
      body: "Фонд Tropical Forests Forever выплатил $380 млн странам, удержавшим вырубку ниже согласованного уровня; больше всех получили Бразилия, Колумбия и Индонезия. Выплаты считают по спутниковым данным — $4 за гектар сохранённого леса.\n\nНе менее 20% каждой выплаты должно доставаться коренным и местным общинам.",
      focus: "Вы следите за климатом: платить за сохранённый лес — новая модель, за которой следит весь мир.",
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
      body: "Installations rose 34% year on year in the third quarter, according to the European Heat Pump Association. Industry groups credit steadier subsidy rules and lower electricity tariffs for households that heat with power.\n\nManufacturers that cut shifts in 2024 are now hiring again.",
      focus: "You follow energy: home heating is where most households feel the energy transition directly.",
    },
    ru: {
      headline: "Продажи тепловых насосов в Германии и Польше восстановились после двух слабых лет",
      body: "По данным Европейской ассоциации тепловых насосов, в третьем квартале установки выросли на 34% год к году. Отрасль объясняет это стабильными правилами субсидий и сниженными тарифами для домов с электроотоплением.\n\nПроизводители, сокращавшие смены в 2024 году, снова нанимают людей.",
      focus: "Вы следите за энергетикой: отопление — то место, где переход на новую энергетику чувствует каждый дом.",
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
      body: "Early data from 14 African countries using the R21 vaccine show a 21% drop in deaths among children under five in districts that started vaccinating in 2024. Hospital admissions for severe malaria fell by about a third.\n\nThe WHO says supply now exceeds 40 million doses a year, and funding, not production, is the limit.",
      focus: "You follow health: it's the clearest real-world evidence yet that the new malaria vaccines work at scale.",
    },
    ru: {
      headline: "Вакцина от малярии снизила детскую смертность на пятую часть в первых районах",
      body: "Первые данные из 14 африканских стран, применяющих вакцину R21, показывают снижение смертности детей до пяти лет на 21% в районах, начавших прививать в 2024 году. Госпитализаций с тяжёлой малярией стало примерно на треть меньше.\n\nВОЗ говорит, что производство превышает 40 млн доз в год и ограничивает теперь финансирование, а не мощности.",
      focus: "Вы следите за здоровьем: это самое ясное подтверждение, что новые вакцины от малярии работают в масштабе.",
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
      body: "Several drugmakers launched copies of the weight-loss and diabetes drug after its patents lapsed in both countries. Prices start at roughly a fifth of the branded product.\n\nDoctors' groups welcomed wider access but warned against buying the injections from unregulated online sellers.",
      focus: "You follow health: cheaper GLP-1 drugs could change who gets treated for obesity and diabetes.",
    },
    ru: {
      headline: "Первые дженерики семаглутида появились в аптеках Индии и Канады",
      body: "Несколько фармкомпаний выпустили копии препарата от диабета и лишнего веса после истечения патентов в обеих странах. Цены начинаются примерно с пятой части стоимости оригинала.\n\nВрачебные ассоциации приветствуют доступность, но предупреждают против покупки уколов у нелегальных онлайн-продавцов.",
      focus: "Вы следите за здоровьем: дешёвые препараты GLP-1 могут изменить, кто получает лечение от ожирения и диабета.",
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
      body: "Delegations met under Turkish and UN mediation to discuss guarantees for commercial vessels using Ukrainian ports. Turkey's foreign ministry described the first day as \"constructive\" but gave no details.\n\nInsurers say war-risk premiums for the route have fallen by half since the spring, and grain exports through Odesa are near pre-war levels.",
      focus: "You're based in Ukraine: shipping guarantees directly affect exports through Odesa's ports.",
    },
    ru: {
      headline: "В Стамбуле возобновились переговоры о безопасности судоходства в Чёрном море",
      body: "Делегации встретились при посредничестве Турции и ООН, чтобы обсудить гарантии для торговых судов, заходящих в украинские порты. МИД Турции назвал первый день «конструктивным», не раскрыв подробностей.\n\nСтраховщики говорят, что премии за военный риск на маршруте с весны снизились вдвое, а экспорт зерна через Одессу близок к довоенному.",
      focus: "Вы в Украине: гарантии судоходства напрямую влияют на экспорт через одесские порты.",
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
      body: "No candidate passed 50% in the first round, which drew 85% of voters under the country's restored compulsory voting. The two finalists differ most on pension reform and lithium policy.\n\nThe run-off is scheduled for 20 December.",
      focus: "You follow politics: Chile's lithium policy matters to battery supply chains worldwide.",
    },
    ru: {
      headline: "В Чили будет второй тур президентских выборов при рекордной явке",
      body: "Ни один кандидат не набрал 50% в первом туре, на который пришли 85% избирателей после возвращения обязательного голосования. Финалисты сильнее всего расходятся в пенсионной реформе и политике по литию.\n\nВторой тур назначен на 20 декабря.",
      focus: "Вы следите за политикой: литиевая политика Чили важна для цепочек поставок батарей по всему миру.",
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
      body: "The Court of Justice said platforms that ask users to either pay or accept personalised ads must also offer a free version with less-personalised advertising. The case was brought by a German consumer group.\n\nRegulators in several countries had paused their own investigations pending the ruling.",
      focus: "You follow law and tech: it changes the choice screens most Europeans see on social apps.",
    },
    ru: {
      headline: "Суд ЕС постановил, что в схеме «плати или соглашайся» нужен третий вариант",
      body: "Суд Европейского союза указал: платформы, которые предлагают либо платить, либо согласиться на персональную рекламу, обязаны дать и бесплатную версию с менее персонализированной рекламой. Иск подала немецкая ассоциация потребителей.\n\nРегуляторы нескольких стран приостанавливали собственные расследования до этого решения.",
      focus: "Вы следите за правом и технологиями: решение меняет экраны выбора, которые видит большинство европейцев.",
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
      body: "An evaluation of 60 secondary schools that moved to four longer days found maths and reading results unchanged, while absences fell by 12%. Teachers reported using the fifth day for planning and tutoring.\n\nThe education ministry will decide in March whether to let more schools opt in.",
      focus: "You follow education: it's one of the first large, measured trials of a shorter school week in Europe.",
    },
    ru: {
      headline: "Эксперимент с четырёхдневной учебной неделей в Португалии не снизил оценки",
      body: "Оценка 60 средних школ, перешедших на четыре удлинённых дня, показала неизменные результаты по математике и чтению, а пропусков стало на 12% меньше. Учителя используют пятый день для подготовки и занятий с отстающими.\n\nМинистерство образования в марте решит, разрешить ли переход другим школам.",
      focus: "Вы следите за образованием: это одно из первых крупных измеренных испытаний короткой учебной недели в Европе.",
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
      body: "The final 88 objects held by German museums arrived in Benin City, completing a transfer agreed in 2022. They will be displayed at the new Edo Museum of West African Art when its first wing opens next year.\n\nSeveral pieces stay in Berlin and Hamburg on long-term loan at Nigeria's request.",
      focus: "You follow culture: it closes one of the most closely watched restitution cases in Europe.",
    },
    ru: {
      headline: "Германия вернула Нигерии последние бенинские бронзы",
      body: "Последние 88 предметов из немецких музеев прибыли в Бенин-Сити, завершив передачу, о которой договорились в 2022 году. Их покажут в новом Музее западноафриканского искусства Эдо, когда в следующем году откроется его первое крыло.\n\nНесколько предметов по просьбе Нигерии остаются в Берлине и Гамбурге в долгосрочной аренде.",
      focus: "Вы следите за культурой: это завершает одно из самых заметных дел о реституции в Европе.",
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
      body: "The combined service launches in January at $11.99 a month, below what either charged alone. Its library of about 14,000 titles makes it the fourth-largest catalogue in the US.\n\nExisting subscribers will be moved automatically; the apps merge in the spring.",
      focus: "You follow entertainment: consolidation is starting to push streaming prices down, not up.",
    },
    ru: {
      headline: "Два средних стриминга завершили слияние и снизили общую цену",
      body: "Объединённый сервис запустится в январе за $11,99 в месяц — дешевле, чем каждый из них по отдельности. Библиотека примерно из 14 тыс. наименований станет четвёртой по размеру в США.\n\nПодписчиков перенесут автоматически, приложения объединят весной.",
      focus: "Вы следите за развлечениями: консолидация начинает снижать цены на стриминг, а не повышать их.",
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
      body: "The narrative adventure from a 30-person team in Kraków beat four big-budget sequels at The Game Awards. It sold 3 million copies in its first two months without a publisher.\n\nThe studio announced a free expansion for the spring.",
      focus: "You follow gaming: small independent teams keep winning against the biggest budgets.",
    },
    ru: {
      headline: "Дебютная игра польской студии стала игрой года",
      body: "Сюжетное приключение команды из 30 человек из Кракова обошло четыре дорогих сиквела на The Game Awards. За первые два месяца игра разошлась тиражом 3 млн копий без издателя.\n\nСтудия анонсировала бесплатное дополнение на весну.",
      focus: "Вы следите за играми: маленькие независимые команды продолжают побеждать самые большие бюджеты.",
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
      body: "A stoppage-time header in Madrid secured Bayer Leverkusen a place in the last 16 on goal difference. Six clubs finished on the same points in the new league table, the tightest finish since the format changed.\n\nThe draw for the knockout round is on Monday.",
      focus: "You follow football: the new format produced its most dramatic final matchday yet.",
    },
    ru: {
      headline: "Гол на последних минутах вывел «Байер» в плей-офф Лиги чемпионов",
      body: "Удар головой в добавленное время в Мадриде принёс леверкузенскому «Байеру» место в 1/8 финала по разнице мячей. Шесть клубов набрали одинаковое число очков — самая плотная концовка с момента смены формата.\n\nЖеребьёвка плей-офф пройдёт в понедельник.",
      focus: "Вы следите за футболом: новый формат подарил самый драматичный финальный тур.",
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
      body: "She finished in 2:08:54, taking 41 seconds off the previous mark on a cool, windless morning. Pacers ran with her to 35 km before she pulled away alone.\n\nWorld Athletics will ratify the record after standard drug testing.",
      focus: "You follow sports: it's the biggest jump in the women's marathon record in over a decade.",
    },
    ru: {
      headline: "Кенийская бегунья побила мировой рекорд в марафоне в Валенсии",
      body: "Она финишировала за 2:08:54, улучшив прежний рекорд на 41 секунду прохладным безветренным утром. Пейсмейкеры вели её до 35-го километра, дальше она бежала одна.\n\nWorld Athletics утвердит рекорд после стандартного допинг-контроля.",
      focus: "Вы следите за спортом: это самый большой скачок женского рекорда в марафоне за десятилетие.",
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
      body: "BloombergNEF's annual survey found average lithium-ion pack prices dropped 14% this year to $88 per kilowatt-hour, driven by cheaper LFP cells from China. At that level, analysts expect mid-size electric cars to match petrol models on sticker price in Europe by 2028.\n\nPrices in the US remain about 30% higher because of tariffs.",
      focus: "You follow cars: cheaper batteries are what finally brings EV prices down to petrol levels.",
    },
    ru: {
      headline: "Цены на батарейные блоки впервые опустились ниже $90 за кВт·ч",
      body: "Ежегодный обзор BloombergNEF показал, что средняя цена литий-ионных блоков за год упала на 14%, до $88 за киловатт-час, — благодаря дешёвым китайским ячейкам LFP. На таком уровне электромобили среднего класса в Европе сравняются по цене с бензиновыми к 2028 году.\n\nВ США цены из-за пошлин остаются примерно на 30% выше.",
      focus: "Вы следите за автомобилями: дешёвые батареи наконец опускают цены электромобилей до уровня бензиновых.",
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
      body: "Austrian Railways' winter timetable adds a nightly Berlin–Rome service via Munich, plus three trains a week from Vienna to Venice. Sleeper cabins with a private shower start at €129.\n\nOperators say demand on existing routes is up 18% on last year.",
      focus: "You follow travel: overnight rail is becoming a real alternative to short flights in Europe.",
    },
    ru: {
      headline: "Новые ночные поезда свяжут Берлин, Вену и Рим с этих выходных",
      body: "Зимнее расписание Австрийских железных дорог добавляет ежедневный ночной поезд Берлин — Рим через Мюнхен и три рейса в неделю из Вены в Венецию. Купе с собственным душем — от €129.\n\nПеревозчики говорят, что спрос на существующих маршрутах вырос на 18% за год.",
      focus: "Вы следите за путешествиями: ночные поезда становятся реальной альтернативой коротким перелётам в Европе.",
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
      headline: "Cocoa prices fall by half from their peak as West African harvests recover",
      body: "Futures in New York dropped below $5,000 a tonne after better weather lifted crops in Ivory Coast and Ghana. Chocolate makers say lower bean prices will take until late next year to reach store shelves.\n\nFarmers' groups warn the drop may slow replanting of ageing trees.",
      focus: "You follow food: the price of chocolate is one of the most visible effects of climate on commodities.",
    },
    ru: {
      headline: "Какао подешевело вдвое от пика после восстановления урожая в Западной Африке",
      body: "Фьючерсы в Нью-Йорке опустились ниже $5000 за тонну: хорошая погода улучшила урожай в Кот-д'Ивуаре и Гане. Производители шоколада говорят, что до полок магазинов снижение дойдёт лишь к концу следующего года.\n\nФермерские объединения предупреждают, что падение цен может замедлить замену старых деревьев.",
      focus: "Вы следите за едой: цена шоколада — один из самых заметных эффектов климата на сырьевых рынках.",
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
      body: "The Bank of England and the FCA set reserve, redemption and disclosure requirements for sterling stablecoins, with issuers holding at least 60% of backing assets as central bank deposits. The regime starts in October 2027.\n\nTwo high-street banks said they plan to issue tokens under the rules.",
      focus: "You follow crypto: regulated stablecoins from banks would bring tokens into everyday payments.",
    },
    ru: {
      headline: "Великобритания утвердила правила для платёжных стейблкоинов",
      body: "Банк Англии и FCA установили требования к резервам, погашению и раскрытию информации для стейблкоинов в фунтах: не менее 60% обеспечения эмитенты должны держать на счетах центробанка. Режим заработает в октябре 2027 года.\n\nДва крупных банка заявили, что планируют выпускать токены по новым правилам.",
      focus: "Вы следите за криптовалютами: регулируемые стейблкоины от банков приведут токены в обычные платежи.",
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
        body: `Several outlets reported on ${label} over the past day. Glyphier grouped the coverage into one story and will keep following it as it develops.\n\nOpen the sources below for the full reporting.`,
        focus: `You asked Glyphier to follow ${label}.`,
      },
      ru: {
        headline: `${label}: главное за неделю в одном месте`,
        body: `За последние сутки о теме «${label}» написали несколько изданий. Glyphier собрал публикации в одну историю и продолжит следить за ней.\n\nПодробности — в источниках ниже.`,
        focus: `Вы попросили Glyphier следить за темой «${label}».`,
      },
    };
  }
  return {
    sources,
    en: {
      headline: `What's changing in ${label}, and why now`,
      body: `New reporting on ${label} points to a shift worth knowing about. Glyphier will flag follow-ups as soon as more sources confirm the details.\n\nThe linked sources have the specifics.`,
      focus: `It matches your interest in ${label}.`,
    },
    ru: {
      headline: `Что меняется в теме «${label}» и почему сейчас`,
      body: `Новые публикации о теме «${label}» указывают на заметный сдвиг. Glyphier сообщит о продолжении, как только детали подтвердят другие источники.\n\nПодробности — по ссылкам.`,
      focus: `Это совпадает с вашим интересом «${label}».`,
    },
  };
}
