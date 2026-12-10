import type { Consequence, Term } from "@/lib/api-types";

/** The full explanation's text, in one language (docs/API.md `Explainer` minus ids, sources and dates). */
export type ExplainerCopy = {
  what_happened: string;
  why_it_matters: string;
  consequences: Consequence[];
  context: string[];
  terms: Term[];
  watch: string[];
  unclear: string[];
  what_changed: string | null;
};

/**
 * Hand-written explainers by story key; every other story gets one derived from its card copy.
 * The first two consequences of each repeat the card's `next` in stories.ts (same horizon and
 * likelihood), so the card and its explainer never disagree.
 */
export const EXPLAINERS: Record<string, { en: ExplainerCopy; ru: ExplainerCopy }> = {
  "eu-ai-code": {
    en: {
      what_happened:
        "The European Commission's AI Office published the final code of practice for makers of general-purpose AI models, the large models behind chatbots and coding assistants. Companies that sign commit to documenting their training data, testing models for systemic risks and reporting serious incidents within 15 days. Signing is voluntary: providers that stay out must show they comply with the AI Act by other means. Fines for the largest providers can reach 3% of global turnover from August 2027.",
      why_it_matters:
        "The AI Act says what model makers owe only in broad terms; this code is the first concrete answer to what counts as enough. That makes it the de facto standard: regulators, customers and lawyers will measure every model sold in Europe against it, whether or not its maker signs. Companies that stay out must convince the AI Office on their own terms, with fines of up to 3% of global turnover at stake — for a company with a 10% profit margin, close to a third of a year's profit. For businesses that build on these models, the documentation duties mean more information about what a model was trained on and how it was tested.",
      consequences: [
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
        {
          text: "Training-data summaries from signatories give rights holders a basis for copyright claims",
          horizon: "months",
          likelihood: "possible",
          who: "Publishers and other rights holders",
        },
        {
          text: "Brussels postpones the August 2027 start of fines under industry and US pressure",
          horizon: "months",
          likelihood: "unlikely",
          who: "AI providers selling in Europe",
        },
      ],
      context: [
        "The AI Act, adopted in 2024, is the EU's law on artificial intelligence. Most of it regulates uses of AI by level of risk, from banned practices such as social scoring to light transparency duties for chatbots. A separate chapter covers general-purpose models, because their risks travel into every product built on them.",
        "Codes of practice are a familiar EU tool: the law sets the goal, industry and regulators agree the detail, and following the code becomes the easy route to compliance. Proving compliance alone is legal too, but slower and less predictable.",
        "For comparison, the GDPR, the EU's privacy law, allows fines of up to 4% of global turnover. Its largest so far, €1.2 billion against Meta in 2023, shows the ceiling is used in practice.",
      ],
      terms: [
        {
          term: "General-purpose AI model",
          plain: "A large model trained on broad data that can be adapted to many tasks, such as the models behind popular chatbots and coding assistants.",
        },
        {
          term: "Code of practice",
          plain: "A detailed rulebook written with industry that explains how to meet a law's requirements; signing is voluntary but makes compliance easier to show.",
        },
        {
          term: "Systemic risk",
          plain: "In the AI Act, the risk that the most powerful models cause harm at scale, for example by helping cyberattacks or spreading a flaw into many products at once.",
        },
        {
          term: "Global turnover",
          plain: "A company's total worldwide revenue before costs, not just what it earns in the EU.",
        },
      ],
      watch: [
        "Which major providers sign, and which say they will prove compliance another way",
        "August 2027, when fines for the largest providers can begin",
      ],
      unclear: [
        "The AI Office has not said how quickly it will assess the case of a provider that doesn't sign.",
        "How \"serious incident\" will be read in practice is not settled; the first reports will test the code's definition.",
      ],
      what_changed: null,
    },
    ru: {
      what_happened:
        "Офис по ИИ Еврокомиссии опубликовал итоговый кодекс практик для разработчиков универсальных ИИ-моделей — крупных моделей, на которых работают чат-боты и помощники для программистов. Подписавшие компании обязуются документировать обучающие данные, проверять модели на системные риски и сообщать о серьёзных инцидентах в течение 15 дней. Подпись добровольна: те, кто останется в стороне, должны доказывать соответствие AI Act другими способами. Штрафы для крупнейших поставщиков с августа 2027 года могут достигать 3% мировой выручки.",
      why_it_matters:
        "Сам AI Act описывает обязанности разработчиков в общих словах; кодекс — первый конкретный ответ на вопрос, чего достаточно. Поэтому он становится фактическим стандартом: регуляторы, клиенты и юристы будут мерить по нему каждую модель на европейском рынке, подписал её создатель документ или нет. Неподписавшим придётся убеждать Офис по ИИ на своих условиях, а на кону штраф до 3% мировой выручки — для компании с маржой 10% это почти треть годовой прибыли. Тем, кто строит продукты на этих моделях, новые требования дадут больше сведений о том, на чём модель обучали и как её проверяли.",
      consequences: [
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
        {
          text: "Сводки обучающих данных дадут правообладателям основу для исков об авторском праве",
          horizon: "months",
          likelihood: "possible",
          who: "Издатели и другие правообладатели",
        },
        {
          text: "Брюссель под давлением отрасли и США отложит начало штрафов, намеченное на август 2027 года",
          horizon: "months",
          likelihood: "unlikely",
          who: "Поставщики ИИ на рынке ЕС",
        },
      ],
      context: [
        "AI Act, принятый в 2024 году, — закон ЕС об искусственном интеллекте. Большая его часть регулирует применение ИИ по уровню риска: от запрещённых практик вроде социального рейтинга до лёгких требований прозрачности для чат-ботов. Универсальным моделям посвящена отдельная глава, потому что их риски переходят во все продукты, построенные на их основе.",
        "Кодексы практик — привычный для ЕС инструмент: закон задаёт цель, отрасль и регулятор договариваются о деталях, и следовать кодексу становится самым простым способом соблюдать закон. Доказывать соответствие самостоятельно тоже законно, но дольше и менее предсказуемо.",
        "Для сравнения: GDPR, европейский закон о персональных данных, допускает штрафы до 4% мировой выручки. Крупнейший из них — €1,2 млрд для Meta в 2023 году — показывает, что потолок применяют на деле.",
      ],
      terms: [
        {
          term: "Универсальная ИИ-модель",
          plain: "Крупная модель, обученная на разнородных данных, которую можно приспособить к множеству задач, — например, модели популярных чат-ботов и помощников для программистов.",
        },
        {
          term: "Кодекс практик",
          plain: "Подробный свод правил, написанный вместе с отраслью: он объясняет, как выполнить требования закона; подпись добровольна, но упрощает доказательство соответствия.",
        },
        {
          term: "Системный риск",
          plain: "В терминах AI Act — риск, что самые мощные модели причинят вред в большом масштабе, например помогут кибератакам или разнесут ошибку сразу по множеству продуктов.",
        },
        {
          term: "Мировая выручка",
          plain: "Вся выручка компании по всему миру до вычета расходов, а не только то, что она зарабатывает в ЕС.",
        },
      ],
      watch: [
        "Какие крупные разработчики подпишут кодекс, а какие объявят, что будут доказывать соответствие иначе",
        "Август 2027 года, когда для крупнейших поставщиков могут начаться штрафы",
      ],
      unclear: [
        "Офис по ИИ не сказал, как быстро будет рассматривать доводы поставщика, который кодекс не подписал.",
        "Как на практике будут толковать понятие «серьёзный инцидент», пока не ясно; определение кодекса проверят первые же сообщения.",
      ],
      what_changed: null,
    },
  },
  "open-weights-model": {
    en: {
      what_happened:
        "Mistral, the Paris-based AI company, released a 24-billion-parameter model that works through problems step by step before answering. It is published under the Apache 2.0 licence, so the weights can be downloaded, modified and used commercially for free. Independent benchmarks place it within a few points of last year's leading closed models on coding and maths, and a compressed version fits in 16 GB of memory. Mistral says enterprise contracts, not licence fees, fund its research.",
      why_it_matters:
        "Until recently, reasoning at this level meant paying per request to a closed provider and sending your data to its servers. A model that fits in 16 GB, the memory of a high-end laptop graphics card, runs on hardware a developer already owns, at no cost per request and without data leaving the building. That matters most for startups, hospitals, law firms and governments that can't or won't send data to US cloud providers. It also squeezes closed providers: when a free model trails them by about a year, their premium has to come from their newest capabilities alone.",
      consequences: [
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
        {
          text: "European public bodies and hospitals adopt the model for in-house tools, citing control over their data",
          horizon: "months",
          likelihood: "possible",
          who: "European governments and hospitals",
        },
        {
          text: "Regulators restrict the release of open models at this capability level",
          horizon: "years",
          likelihood: "unlikely",
          who: "Open-source AI developers",
        },
      ],
      context: [
        "A model's weights are the billions of numbers it learned in training; whoever has them can run the model. Closed providers such as OpenAI and Anthropic keep their weights private and sell access, while open-weights labs such as Mistral, Meta and several Chinese companies publish them. Open weights are not fully open source: the training data and code usually stay private.",
        "Benchmarks are standard test sets, such as competition maths problems or coding tasks with automatic checks. They are useful for comparing models but imperfect: models can be tuned to them, and a few points' difference may not show in everyday use.",
        "Mistral was founded in 2023 by former Google DeepMind and Meta researchers. It is one of Europe's best-funded AI labs and has alternated between open releases and commercial-only ones.",
      ],
      terms: [
        {
          term: "Open weights",
          plain: "The trained model itself is published, so anyone can download and run it; the training data and code may still be private.",
        },
        {
          term: "Parameters",
          plain: "The adjustable numbers inside a model; more parameters usually means more capability and more memory needed.",
        },
        {
          term: "Quantised",
          plain: "Stored with fewer digits per number, so the model needs less memory at a small cost in accuracy.",
        },
        {
          term: "Apache 2.0",
          plain: "A permissive licence that allows free commercial use and modification, as long as the licence notice is kept.",
        },
        {
          term: "Reasoning model",
          plain: "A model that works through intermediate steps before answering, which helps on maths and coding but makes replies slower.",
        },
      ],
      watch: [
        "Independent tests of the quantised version, which may lose more accuracy than the full model",
        "Whether rival labs answer with open models of a similar size before the end of January",
      ],
      unclear: [
        "The benchmark results cover coding and maths; how the model does on writing, long documents or other languages has not been independently measured.",
        "Mistral has not said how much accuracy the 16 GB quantised version gives up compared with the full model.",
        "The company says enterprise revenue funds its research but has not published figures showing it covers the cost of training.",
      ],
      what_changed: null,
    },
    ru: {
      what_happened:
        "Парижская компания Mistral выпустила модель на 24 млрд параметров, которая, прежде чем ответить, рассуждает шаг за шагом. Она опубликована под лицензией Apache 2.0: веса можно бесплатно скачать, изменять и использовать в коммерческих продуктах. По независимым тестам модель отстаёт от прошлогодних закрытых лидеров в программировании и математике всего на несколько пунктов, а сжатая версия помещается в 16 ГБ памяти. Mistral говорит, что исследования оплачивают корпоративные контракты, а не лицензии.",
      why_it_matters:
        "До недавнего времени рассуждения такого уровня означали оплату каждого запроса закрытому поставщику и отправку данных на его серверы. Модель, которой хватает 16 ГБ — памяти мощной ноутбучной видеокарты, — работает на железе, которое у разработчика уже есть, без платы за запросы и без передачи данных наружу. Важнее всего это для стартапов, больниц, юридических фирм и госорганов, которые не могут или не хотят отправлять данные американским облачным провайдерам. Закрытым лабораториям становится теснее: если бесплатная модель отстаёт от них примерно на год, оправдывать наценку приходится только самыми новыми возможностями.",
      consequences: [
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
        {
          text: "Европейские госорганы и больницы возьмут модель для внутренних сервисов, чтобы держать данные у себя",
          horizon: "months",
          likelihood: "possible",
          who: "Госорганы и больницы Европы",
        },
        {
          text: "Регуляторы ограничат публикацию открытых моделей такого уровня",
          horizon: "years",
          likelihood: "unlikely",
          who: "Разработчики открытого ИИ",
        },
      ],
      context: [
        "Веса модели — миллиарды чисел, полученных при обучении; у кого они есть, тот может запустить модель. Закрытые поставщики вроде OpenAI и Anthropic держат веса у себя и продают доступ, а лаборатории с открытыми весами — Mistral, Meta, ряд китайских компаний — их публикуют. Открытые веса — ещё не полностью открытый код: обучающие данные и код обычно остаются закрытыми.",
        "Бенчмарки — стандартные наборы задач, например олимпиадная математика или задачи по программированию с автоматической проверкой. Они удобны для сравнения моделей, но несовершенны: модель можно под них подогнать, а разница в несколько пунктов не всегда заметна в повседневной работе.",
        "Mistral основали в 2023 году бывшие исследователи Google DeepMind и Meta. Это одна из самых хорошо финансируемых ИИ-лабораторий Европы, и она чередует открытые релизы с чисто коммерческими.",
      ],
      terms: [
        {
          term: "Открытые веса",
          plain: "Сама обученная модель опубликована, и её может скачать и запустить любой; обучающие данные и код при этом могут оставаться закрытыми.",
        },
        {
          term: "Параметры",
          plain: "Настраиваемые числа внутри модели; чем их больше, тем модель обычно способнее и тем больше ей нужно памяти.",
        },
        {
          term: "Квантование",
          plain: "Хранение каждого числа модели с меньшей точностью: памяти нужно меньше, а качество падает незначительно.",
        },
        {
          term: "Apache 2.0",
          plain: "Свободная лицензия, которая разрешает бесплатно использовать и изменять код в коммерческих целях при сохранении текста лицензии.",
        },
        {
          term: "Модель с рассуждениями",
          plain: "Модель, которая проходит промежуточные шаги, прежде чем ответить; это помогает в математике и программировании, но замедляет ответы.",
        },
      ],
      watch: [
        "Независимые тесты сжатой версии, которая может терять больше точности, чем полная модель",
        "Ответят ли конкуренты открытыми моделями похожего размера до конца января",
      ],
      unclear: [
        "Результаты тестов касаются программирования и математики; как модель справляется с текстами, длинными документами и другими языками, независимо пока не измеряли.",
        "Mistral не раскрыла, сколько точности теряет квантованная версия на 16 ГБ по сравнению с полной.",
        "Компания говорит, что исследования окупает корпоративная выручка, но цифр, подтверждающих, что она покрывает обучение, не публиковала.",
      ],
      what_changed: null,
    },
  },
  "fusion-milestone": {
    en: {
      what_happened:
        "Engineers at the UK's Culham fusion campus kept a high-confinement plasma running for just over nine minutes, more than three times the machine's previous record. The run used new tungsten wall tiles designed to carry heat away without releasing material into the plasma. The team stresses that the machine still uses far more energy than it produces, and presents the result as a test of materials, not of power output.",
      why_it_matters:
        "Fusion has two separate hurdles: getting more energy out than you put in, and running a machine long and reliably enough to be a power plant. This result is about the second. During a run, the wall facing the plasma heats up steadily; if it erodes, metal atoms leak into the plasma, cool it and end the run. Tiles that last nine minutes without doing that suggest the hours-long runs a plant needs are an engineering problem, not a dead end.",
      consequences: [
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
        {
          text: "The tile design feeds into STEP, the UK's prototype fusion plant planned to run around 2040",
          horizon: "years",
          likelihood: "likely",
          who: "UK fusion programme",
        },
      ],
      context: [
        "A tokamak is a doughnut-shaped machine that uses powerful magnets to hold plasma, gas heated well above 100 million °C, away from its walls. High-confinement mode, discovered in 1982, is a state in which the plasma keeps its heat much better, and future power plants are designed around it.",
        "The record here is the machine's own. In early 2025, China's EAST held a high-confinement plasma for about 18 minutes, and France's WEST, which also has tungsten walls, kept a plasma going for 22 minutes. Comparisons across machines are rough, because size, temperature and density all differ.",
        "The race for net energy is separate. In 2022 the US National Ignition Facility, which uses lasers rather than magnets, became the first experiment to get more energy out of its fuel than its lasers delivered, though not more than the whole facility consumed.",
      ],
      terms: [
        {
          term: "Tokamak",
          plain: "A doughnut-shaped fusion machine that uses magnetic fields to keep superheated plasma away from its walls.",
        },
        {
          term: "Plasma",
          plain: "Gas so hot that electrons are stripped from their atoms; fusion happens inside it.",
        },
        {
          term: "High-confinement mode",
          plain: "An operating state in which the plasma loses heat much more slowly, which makes fusion easier to sustain.",
        },
        {
          term: "Tungsten",
          plain: "The metal with the highest melting point, about 3,400 °C, used for the parts of the wall that take the most heat.",
        },
      ],
      watch: [
        "The peer-reviewed paper with full run data, which will show how much the tiles eroded",
        "Whether the team attempts longer runs on the same tiles next year",
      ],
      unclear: [
        "The team has not yet published how much the tiles eroded during the run, which decides how long such walls would last in a plant.",
        "Comparisons with other machines' records depend on plasma conditions that have not been released in full.",
      ],
      what_changed: null,
    },
    ru: {
      what_happened:
        "Инженеры британского термоядерного кампуса Калэм удерживали плазму в режиме высокого удержания чуть больше девяти минут — втрое дольше прежнего рекорда установки. В запуске использовали новые вольфрамовые плитки стенок, которые отводят тепло, не выбрасывая материал в плазму. Команда подчёркивает: установка по-прежнему потребляет намного больше энергии, чем производит, и результат — это проверка материалов, а не выработки.",
      why_it_matters:
        "У термоядерной энергетики две отдельные задачи: получить больше энергии, чем затрачено, и заставить установку работать достаточно долго и надёжно, чтобы она стала электростанцией. Этот результат — про вторую. Во время запуска обращённая к плазме стенка постоянно нагревается; если она разрушается, атомы металла попадают в плазму, остужают её и обрывают запуск. Плитки, выдержавшие девять минут без этого, — довод в пользу того, что многочасовая работа станции — инженерная задача, а не тупик.",
      consequences: [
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
        {
          text: "Конструкция плиток войдёт в STEP — британский прототип станции, который должен заработать около 2040 года",
          horizon: "years",
          likelihood: "likely",
          who: "Британская термоядерная программа",
        },
      ],
      context: [
        "Токамак — установка в форме бублика, где мощные магниты удерживают плазму — газ, нагретый намного выше 100 млн °C, — так, чтобы она не касалась стенок. Режим высокого удержания, открытый в 1982 году, — состояние, при котором плазма гораздо лучше сохраняет тепло; именно под него проектируют будущие электростанции.",
        "Речь о рекорде самой установки. В начале 2025 года китайский EAST удерживал плазму в режиме высокого удержания около 18 минут, а французский WEST, тоже с вольфрамовыми стенками, поддерживал плазму 22 минуты. Сравнивать установки можно лишь грубо: у них разные размеры, температура и плотность плазмы.",
        "Гонка за выходом энергии идёт отдельно. В 2022 году американская National Ignition Facility, где вместо магнитов используют лазеры, впервые получила от топлива больше энергии, чем доставили к нему лазеры, — но не больше, чем потребила вся установка.",
      ],
      terms: [
        {
          term: "Токамак",
          plain: "Термоядерная установка в форме бублика, в которой магнитное поле удерживает раскалённую плазму вдали от стенок.",
        },
        {
          term: "Плазма",
          plain: "Газ настолько горячий, что электроны отрываются от атомов; в ней и идёт синтез.",
        },
        {
          term: "Режим высокого удержания",
          plain: "Режим работы, при котором плазма теряет тепло гораздо медленнее и синтез проще поддерживать.",
        },
        {
          term: "Вольфрам",
          plain: "Самый тугоплавкий металл, плавится примерно при 3400 °C; из него делают участки стенки, которые принимают больше всего тепла.",
        },
      ],
      watch: [
        "Рецензируемая статья с полными данными запуска — она покажет, насколько износились плитки",
        "Попробует ли команда в следующем году более длинные запуски на тех же плитках",
      ],
      unclear: [
        "Команда пока не опубликовала, насколько плитки износились за запуск, а от этого зависит, сколько такие стенки прослужат на станции.",
        "Сравнение с рекордами других установок зависит от параметров плазмы, которые полностью не раскрыты.",
      ],
      what_changed: null,
    },
  },
  "starship-propellant": {
    en: {
      what_happened:
        "SpaceX docked two Starship vehicles in low Earth orbit and pumped about 40 tonnes of liquid oxygen from one to the other. The company says the transfer ran at the planned rate and that less propellant boiled away than its models predicted. Space stations routinely take on storable fuels, but super-cold propellants like liquid oxygen had never been moved between two vehicles at this scale. Refuelling in orbit is the main unproven step before Starship can land NASA astronauts on the Moon.",
      why_it_matters:
        "NASA's plan for its next crewed Moon landing uses a Starship as the lander, and a Starship that reaches orbit has burned most of its propellant getting there. To continue to the Moon it must be refilled by a series of tanker flights; public estimates of how many have ranged from about ten to nearly twenty. The test shows that docking and pumping work, and lower-than-modelled boil-off, if it holds, means fewer tankers per mission and a shorter, cheaper campaign.",
      consequences: [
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
        {
          text: "A Moon-bound Starship is fully refuelled in orbit, with every tanker flight, before the end of 2027",
          horizon: "months",
          likelihood: "unlikely",
          who: "NASA astronauts",
        },
        {
          text: "Refuelling in orbit becomes a commercial service for satellites and probes beyond low orbit",
          horizon: "years",
          likelihood: "possible",
          who: "Satellite and deep-space operators",
        },
      ],
      context: [
        "Starship is SpaceX's fully reusable rocket: a Super Heavy booster topped by the Starship upper stage, together the most powerful rocket ever flown. In 2021 NASA picked a modified Starship as the lander for Artemis III, the mission meant to put astronauts on the Moon for the first time since 1972.",
        "Liquid oxygen must stay below −183 °C. In orbit, sunlight warms the tanks and some of the liquid boils into gas that has to be vented, so a waiting tanker loses propellant every hour. In weightlessness the liquid also floats away from the pumps, so ships fire small thrusters to settle it before a transfer.",
        "As of late 2026, the date of the crewed landing depends heavily on how quickly refuelling moves from single tests to routine operations.",
      ],
      terms: [
        {
          term: "Propellant transfer",
          plain: "Pumping fuel or oxidiser from one spacecraft to another while both are in orbit.",
        },
        {
          term: "Boil-off",
          plain: "Super-cold liquid propellant warming up, turning to gas and being lost.",
        },
        {
          term: "Low Earth orbit",
          plain: "Orbits a few hundred kilometres up, where the International Space Station flies; getting there uses most of a rocket's energy.",
        },
        {
          term: "Tanker flight",
          plain: "A Starship launched only to carry propellant up to another ship waiting in orbit.",
        },
      ],
      watch: [
        "Independent data on the boil-off rate, which SpaceX has described but not published",
        "The methane transfer test, the second half of the refuelling demonstration",
        "NASA's next schedule update for the crewed landing",
      ],
      unclear: [
        "The rate and loss figures come from SpaceX; NASA has not published its own assessment of the test.",
        "How many tanker flights a lunar mission needs is still disputed; public estimates range from about ten to nearly twenty.",
      ],
      what_changed: null,
    },
    ru: {
      what_happened:
        "SpaceX состыковала два корабля Starship на низкой околоземной орбите и перекачала из одного в другой около 40 тонн жидкого кислорода. По словам компании, перекачка шла с расчётной скоростью, а испарилось меньше топлива, чем предсказывали модели. Космические станции регулярно принимают топливо, которое можно долго хранить, но сверххолодные компоненты вроде жидкого кислорода между двумя кораблями в таком объёме ещё не перекачивали. Дозаправка на орбите — главный непроверенный шаг перед тем, как Starship сможет высадить астронавтов NASA на Луну.",
      why_it_matters:
        "В плане NASA для следующей пилотируемой высадки на Луну посадочным модулем служит Starship, а корабль, вышедший на орбиту, уже сжёг большую часть топлива. Чтобы лететь дальше, его нужно дозаправить серией полётов танкеров; публичные оценки их числа — от десяти до почти двадцати. Испытание показало, что стыковка и перекачка работают, а если потери на испарение и правда ниже расчётных, танкеров на миссию понадобится меньше, а кампания станет короче и дешевле.",
      consequences: [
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
        {
          text: "До конца 2027 года летящий к Луне Starship полностью дозаправят на орбите всеми танкерами",
          horizon: "months",
          likelihood: "unlikely",
          who: "Астронавты NASA",
        },
        {
          text: "Дозаправка на орбите станет коммерческой услугой для спутников и зондов за пределами низкой орбиты",
          horizon: "years",
          likelihood: "possible",
          who: "Операторы спутников и дальних миссий",
        },
      ],
      context: [
        "Starship — полностью многоразовая ракета SpaceX: ускоритель Super Heavy и верхняя ступень Starship, вместе — самая мощная ракета из когда-либо летавших. В 2021 году NASA выбрало модифицированный Starship посадочным модулем для Artemis III — миссии, которая должна впервые с 1972 года высадить людей на Луну.",
        "Жидкий кислород должен оставаться холоднее −183 °C. На орбите солнце греет баки, часть жидкости выкипает, и газ приходится стравливать, так что ожидающий танкер теряет топливо каждый час. В невесомости жидкость к тому же отплывает от насосов, поэтому перед перекачкой корабли включают небольшие двигатели, чтобы осадить её.",
        "По состоянию на конец 2026 года дата пилотируемой высадки во многом зависит от того, как быстро дозаправка перейдёт от единичных испытаний к рутинной работе.",
      ],
      terms: [
        {
          term: "Перекачка топлива",
          plain: "Перелив горючего или окислителя из одного корабля в другой, когда оба находятся на орбите.",
        },
        {
          term: "Испарение топлива",
          plain: "Сверххолодное жидкое топливо нагревается, превращается в газ и теряется.",
        },
        {
          term: "Низкая околоземная орбита",
          plain: "Орбиты на высоте нескольких сотен километров, где летает МКС; чтобы туда попасть, ракета тратит большую часть энергии.",
        },
        {
          term: "Танкер",
          plain: "Starship, запущенный только для того, чтобы доставить топливо другому кораблю, ждущему на орбите.",
        },
      ],
      watch: [
        "Независимые данные о потерях на испарение: SpaceX их описала, но не опубликовала",
        "Испытание с перекачкой метана — вторая половина демонстрации дозаправки",
        "Следующее обновление графика NASA для пилотируемой высадки",
      ],
      unclear: [
        "Данные о скорости и потерях исходят от SpaceX; собственную оценку испытания NASA не публиковало.",
        "Сколько танкеров нужно для лунной миссии, по-прежнему спорно: публичные оценки — от десяти до почти двадцати.",
      ],
      what_changed: null,
    },
  },
  "black-sea-talks": {
    en: {
      what_happened:
        "Delegations met in Istanbul under Turkish and UN mediation to discuss guarantees for commercial ships sailing to and from Ukrainian ports. Turkey's foreign ministry called the first day \"constructive\" but gave no details. On the second day, Turkey said, the sides agreed to set up a joint centre in Istanbul to monitor ship movements and left binding guarantees for a further round in January. Insurers say war-risk premiums on the route have fallen by half since the spring, and grain exports through Odesa are close to pre-war levels.",
      why_it_matters:
        "Ukraine's sea route works today without a formal agreement: ships sail because insurers and shipowners judge the risk acceptable. A single strike on a port or a ship could change that and send premiums back up. Written guarantees backed by Turkey and the UN would put a floor under that risk, keeping export costs down for Ukrainian farmers and grain cheaper for importers in the Middle East and Africa.",
      consequences: [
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
        {
          text: "The monitoring centre in Istanbul starts work before the January round",
          horizon: "weeks",
          likelihood: "likely",
          who: "Ships calling at Odesa",
        },
        {
          text: "The talks widen into negotiations on a broader ceasefire",
          horizon: "months",
          likelihood: "unlikely",
          who: "Ukraine and Russia",
        },
      ],
      context: [
        "In July 2022, Turkey and the UN brokered the Black Sea Grain Initiative, which let ships carry Ukrainian grain from ports around Odesa under the watch of a joint centre in Istanbul. Russia left the deal in July 2023. Ukraine then opened its own corridor along its coast, protected by its forces, and exports recovered without a formal agreement.",
        "Before the full-scale invasion, Ukraine was one of the world's largest exporters of wheat, maize and sunflower oil, and most of it left by sea. Buyers in Egypt, Turkey and other countries across the Middle East, North Africa and Asia depend on it.",
      ],
      terms: [
        {
          term: "War-risk premium",
          plain: "An extra insurance charge for sailing into a conflict zone, set per voyage and often as a share of the ship's value.",
        },
        {
          term: "Guarantees",
          plain: "Commitments by the parties and mediators not to attack or interfere with commercial ships on an agreed route.",
        },
        {
          term: "Joint coordination centre",
          plain: "A shared office where the sides track ships and resolve incidents, as Istanbul hosted under the 2022 grain deal.",
        },
      ],
      watch: [
        "The follow-up round in January, with binding guarantees on the agenda",
        "Insurers' war-risk rates for Odesa in the weeks after the talks",
      ],
      unclear: [
        "Turkey has given no details of the proposals discussed, and the other delegations have not commented.",
        "Whether the monitoring centre would also inspect ships, as under the 2022 deal, is not yet known.",
      ],
      what_changed:
        "On day two the sides agreed to set up a joint centre in Istanbul to monitor ships, Turkey said, and left binding guarantees for a January round. It is the first concrete step since the talks resumed, though nothing yet binds either side.",
    },
    ru: {
      what_happened:
        "Делегации встретились в Стамбуле при посредничестве Турции и ООН, чтобы обсудить гарантии для торговых судов, идущих в украинские порты и из них. МИД Турции назвал первый день «конструктивным», не раскрыв подробностей. На второй день, по словам Турции, стороны договорились создать в Стамбуле совместный центр наблюдения за движением судов, а обязывающие гарантии отложили до январского раунда. Страховщики говорят, что премии за военный риск на маршруте с весны снизились вдвое, а экспорт зерна через Одессу близок к довоенному.",
      why_it_matters:
        "Сейчас морской маршрут Украины работает без формального соглашения: суда ходят, потому что страховщики и судовладельцы считают риск приемлемым. Один удар по порту или судну может это изменить, и премии снова вырастут. Письменные гарантии при поддержке Турции и ООН ограничили бы этот риск, удерживая низкими расходы украинских аграриев и цены на зерно для импортёров на Ближнем Востоке и в Африке.",
      consequences: [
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
        {
          text: "Центр наблюдения в Стамбуле начнёт работу ещё до январского раунда",
          horizon: "weeks",
          likelihood: "likely",
          who: "Суда, заходящие в Одессу",
        },
        {
          text: "Переговоры перерастут в обсуждение более широкого прекращения огня",
          horizon: "months",
          likelihood: "unlikely",
          who: "Украина и Россия",
        },
      ],
      context: [
        "В июле 2022 года Турция и ООН заключили Черноморскую зерновую инициативу: суда вывозили украинское зерно из портов Одесского региона под наблюдением совместного центра в Стамбуле. В июле 2023 года Россия из сделки вышла. Украина открыла собственный коридор вдоль побережья под защитой своих сил, и экспорт восстановился без формального соглашения.",
        "До полномасштабного вторжения Украина была одним из крупнейших в мире экспортёров пшеницы, кукурузы и подсолнечного масла, и большая часть шла морем. От этих поставок зависят покупатели в Египте, Турции и других странах Ближнего Востока, Северной Африки и Азии.",
      ],
      terms: [
        {
          term: "Премия за военный риск",
          plain: "Дополнительная страховая плата за заход в зону конфликта; её назначают на каждый рейс, часто в процентах от стоимости судна.",
        },
        {
          term: "Гарантии",
          plain: "Обязательства сторон и посредников не атаковать торговые суда на согласованном маршруте и не мешать им.",
        },
        {
          term: "Совместный координационный центр",
          plain: "Общий офис, где стороны отслеживают суда и разбирают инциденты, — такой работал в Стамбуле по сделке 2022 года.",
        },
      ],
      watch: [
        "Январский раунд, на котором в повестке обязывающие гарантии",
        "Ставки страховщиков за военный риск для Одессы в первые недели после переговоров",
      ],
      unclear: [
        "Турция не раскрыла, какие предложения обсуждались, а другие делегации ход переговоров не комментировали.",
        "Будет ли центр наблюдения досматривать суда, как по сделке 2022 года, пока неизвестно.",
      ],
      what_changed:
        "На второй день стороны договорились создать в Стамбуле совместный центр наблюдения за судами, сообщила Турция, а обязывающие гарантии отложили до январского раунда. Это первый конкретный шаг с начала переговоров, хотя пока ни одна сторона ничем не связана.",
    },
  },
  "ecb-rates": {
    en: {
      what_happened:
        "The European Central Bank left its deposit rate at 2% for the fourth meeting in a row. Its staff now forecast inflation of 1.9% and economic growth of 1.2% for next year. President Christine Lagarde said the bar for another cut was \"high\", and the euro rose slightly after her remarks.",
      why_it_matters:
        "The deposit rate is the interest banks earn on money they park at the ECB, and it anchors what they pay savers and charge borrowers across the eurozone. With inflation forecast just under the 2% target, the ECB has no reason to cut to support the economy or to raise rates to cool prices. Lagarde's \"high bar\" tells markets the pause is a policy, not a lull, so variable-rate mortgages, business loans and savings rates should stay roughly where they are for months. The slightly stronger euro follows from that: fewer expected cuts make euro deposits more attractive to investors.",
      consequences: [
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
        {
          text: "Weaker data push the ECB to cut again in the first half of 2027",
          horizon: "months",
          likelihood: "unlikely",
          who: "Eurozone households and businesses",
        },
        {
          text: "A firmer euro makes eurozone exports slightly pricier abroad and imports slightly cheaper",
          horizon: "months",
          likelihood: "possible",
          who: "Exporters and importers",
        },
      ],
      context: [
        "The ECB sets interest rates for the countries that use the euro, aiming for inflation of 2% over the medium term. It raised rates sharply in 2022–23, when inflation passed 10%, then cut them from mid-2024 as prices cooled, taking the deposit rate from 4% down to 2%.",
        "Many economists put the neutral rate for the eurozone, one that neither stimulates nor holds back the economy, at around 2%. That is why the ECB sees little reason to move in either direction while inflation sits near target.",
      ],
      terms: [
        {
          term: "Deposit rate",
          plain: "The interest the ECB pays banks on money they leave with it overnight; it is the main rate steering eurozone borrowing costs.",
        },
        {
          term: "Staff projections",
          plain: "The ECB economists' forecasts for inflation and growth, updated four times a year, which guide the rate decision.",
        },
        {
          term: "Neutral rate",
          plain: "The interest rate that neither speeds up nor slows down the economy; it can only be estimated, not observed.",
        },
      ],
      watch: [
        "The ECB's first rate decision of 2027",
        "Eurozone inflation for December, published in early January",
      ],
      unclear: [
        "Lagarde did not say what would clear the \"high\" bar for another cut, such as a specific fall in inflation or growth.",
        "The 1.9% inflation forecast rests on assumptions about energy prices and the euro that can shift quickly.",
      ],
      what_changed: null,
    },
    ru: {
      what_happened:
        "Европейский центральный банк четвёртое заседание подряд оставил депозитную ставку на уровне 2%. Его экономисты теперь прогнозируют на следующий год инфляцию 1,9% и рост экономики 1,2%. Президент ЕЦБ Кристин Лагард сказала, что планка для нового снижения «высока», и после её слов евро немного подорожал.",
      why_it_matters:
        "Депозитная ставка — это процент, который банки получают за деньги, оставленные в ЕЦБ; от неё зависят ставки по вкладам и кредитам по всей еврозоне. При инфляции чуть ниже цели в 2% у ЕЦБ нет причин ни снижать ставку, чтобы поддержать экономику, ни повышать её, чтобы сдержать цены. Слова Лагард о «высокой планке» говорят рынкам, что пауза — это политика, а не затишье, так что плавающие ставки по ипотеке, кредиты бизнесу и проценты по вкладам ещё несколько месяцев останутся примерно на нынешнем уровне. Отсюда и чуть более крепкий евро: чем меньше ожидаемых снижений, тем привлекательнее для инвесторов вложения в евро.",
      consequences: [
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
        {
          text: "Из-за слабых данных ЕЦБ снова снизит ставку в первой половине 2027 года",
          horizon: "months",
          likelihood: "unlikely",
          who: "Домохозяйства и бизнес еврозоны",
        },
        {
          text: "Более крепкий евро немного удорожит экспорт еврозоны и удешевит импорт",
          horizon: "months",
          likelihood: "possible",
          who: "Экспортёры и импортёры",
        },
      ],
      context: [
        "ЕЦБ устанавливает ставки для стран, использующих евро; его цель — инфляция 2% в среднесрочной перспективе. В 2022–2023 годах, когда инфляция превысила 10%, банк резко поднял ставки, а с середины 2024 года, когда цены успокоились, снижал их и довёл депозитную ставку с 4% до 2%.",
        "Многие экономисты считают уровень около 2% примерно нейтральным для еврозоны: он не разгоняет экономику и не тормозит её. Поэтому, пока инфляция у цели, ЕЦБ не видит особых причин двигать ставку в какую-либо сторону.",
      ],
      terms: [
        {
          term: "Депозитная ставка",
          plain: "Процент, который ЕЦБ платит банкам за деньги, оставленные у него на ночь; главная ставка, от которой зависит стоимость кредитов в еврозоне.",
        },
        {
          term: "Прогнозы экономистов ЕЦБ",
          plain: "Оценки инфляции и роста, которые экономисты банка обновляют четыре раза в год; на них опирается решение по ставке.",
        },
        {
          term: "Нейтральная ставка",
          plain: "Ставка, которая не ускоряет и не замедляет экономику; её можно только оценить, а не измерить.",
        },
      ],
      watch: [
        "Первое решение ЕЦБ по ставке в 2027 году",
        "Данные об инфляции в еврозоне за декабрь, которые выйдут в начале января",
      ],
      unclear: [
        "Лагард не сказала, что именно позволило бы преодолеть «высокую планку» — например, насколько должны упасть инфляция или рост.",
        "Прогноз инфляции в 1,9% опирается на допущения о ценах на энергию и курсе евро, которые могут быстро измениться.",
      ],
      what_changed: null,
    },
  },
  "malaria-vaccine": {
    en: {
      what_happened:
        "Early data from 14 African countries using the R21 malaria vaccine show deaths among children under five falling by 21% in districts that started vaccinating in 2024. Hospital admissions for severe malaria in those districts fell by about a third. The WHO says supply now exceeds 40 million doses a year and that funding, not production, limits how many children can be reached.",
      why_it_matters:
        "Malaria killed about 600,000 people in 2023, according to the WHO, most of them African children under five. Trials had shown that R21 prevents infection; these figures are the first large-scale sign that it also prevents deaths in ordinary health systems, where children miss doses and clinics run short. If the 21% holds as the rollout widens, it would mean tens of thousands of children's lives a year. And because supply is no longer the bottleneck, each extra dollar of funding now turns fairly directly into vaccinated children.",
      consequences: [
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
        {
          text: "Countries that have not started yet apply to Gavi to introduce the vaccine",
          horizon: "months",
          likelihood: "likely",
          who: "African health ministries",
        },
        {
          text: "Cases rebound where bed-net and spraying budgets are cut to pay for vaccines",
          horizon: "years",
          likelihood: "possible",
          who: "Communities in malaria-endemic areas",
        },
      ],
      context: [
        "Malaria is spread by mosquitoes and caused by a parasite, not a virus, one reason vaccines took decades to develop. The first, RTS,S, was recommended by the WHO in 2021; in pilots in Ghana, Kenya and Malawi it was followed by a 13% drop in deaths among children old enough to be vaccinated. R21, developed at Oxford and made by the Serum Institute of India, was recommended in 2023 and is cheaper and easier to produce in volume.",
        "Both vaccines are given in four doses, starting at about five months old. They are added to bed nets, preventive medicines and indoor spraying, not used instead of them.",
        "Gavi, the alliance that pays for most vaccines in low-income countries, raised less than it asked for at its 2025 pledging round, which is why money now limits the rollout.",
      ],
      terms: [
        {
          term: "R21",
          plain: "A malaria vaccine developed at the University of Oxford and made by the Serum Institute of India, given in four doses.",
        },
        {
          term: "Severe malaria",
          plain: "The life-threatening form of the disease, with complications such as severe anaemia or brain swelling, that usually needs hospital care.",
        },
        {
          term: "Gavi",
          plain: "An international alliance, funded mainly by governments and foundations, that buys vaccines for lower-income countries.",
        },
      ],
      watch: [
        "The WHO's full analysis of the rollout data, including how districts were compared",
        "Donor pledges to Gavi for 2027",
      ],
      unclear: [
        "The 21% figure comes from early district data; the WHO has not published the full analysis.",
        "Districts that started in 2024 may differ from later ones, for example in how strong their health services are, so the effect could be larger or smaller elsewhere.",
      ],
      what_changed: null,
    },
    ru: {
      what_happened:
        "Первые данные из 14 африканских стран, применяющих вакцину R21, показывают: в районах, начавших прививать в 2024 году, смертность детей до пяти лет снизилась на 21%. Госпитализаций с тяжёлой малярией там стало примерно на треть меньше. ВОЗ говорит, что производство вакцины превышает 40 млн доз в год и охват детей теперь ограничивает финансирование, а не мощности.",
      why_it_matters:
        "По данным ВОЗ, в 2023 году малярия унесла около 600 тыс. жизней, в основном африканских детей до пяти лет. Испытания показали, что R21 защищает от заражения; эти цифры — первый масштабный признак того, что она спасает и жизни в обычной системе здравоохранения, где дети пропускают дозы, а в клиниках бывают перебои. Если 21% сохранится при расширении прививок, это десятки тысяч детских жизней в год. А раз поставки больше не узкое место, каждый дополнительный доллар финансирования почти напрямую превращается в привитых детей.",
      consequences: [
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
        {
          text: "Страны, ещё не начавшие прививать, подадут в Gavi заявки на вакцину",
          horizon: "months",
          likelihood: "likely",
          who: "Минздравы африканских стран",
        },
        {
          text: "Заболеваемость вырастет там, где ради вакцин урежут бюджеты на сетки и обработку домов",
          horizon: "years",
          likelihood: "possible",
          who: "Жители эндемичных по малярии регионов",
        },
      ],
      context: [
        "Малярию переносят комары, а вызывает паразит, а не вирус, — одна из причин, почему вакцины создавали десятилетиями. Первую, RTS,S, ВОЗ рекомендовала в 2021 году; в пилотных программах в Гане, Кении и Малави после её внедрения смертность детей прививочного возраста снизилась на 13%. R21, разработанную в Оксфорде и выпускаемую индийским Serum Institute, рекомендовали в 2023 году; она дешевле, и её проще производить в больших объёмах.",
        "Обе вакцины вводят в четыре дозы, начиная примерно с пяти месяцев. Прививки дополняют сетки от комаров, профилактические препараты и обработку домов, а не заменяют их.",
        "Gavi — альянс, который оплачивает большинство вакцин для бедных стран, — на донорской конференции 2025 года собрал меньше, чем просил; поэтому сейчас прививки упираются в деньги.",
      ],
      terms: [
        {
          term: "R21",
          plain: "Вакцина от малярии, разработанная в Оксфордском университете и выпускаемая индийским Serum Institute; вводится в четыре дозы.",
        },
        {
          term: "Тяжёлая малярия",
          plain: "Опасная для жизни форма болезни с осложнениями вроде тяжёлой анемии или отёка мозга; обычно требует госпитализации.",
        },
        {
          term: "Gavi",
          plain: "Международный альянс, финансируемый в основном правительствами и фондами, который закупает вакцины для стран с низким доходом.",
        },
      ],
      watch: [
        "Полный анализ данных ВОЗ, в том числе как сравнивали районы",
        "Обещания доноров Gavi на 2027 год",
      ],
      unclear: [
        "Цифра 21% основана на предварительных данных по районам; полный анализ ВОЗ ещё не опубликовала.",
        "Районы, начавшие в 2024 году, могут отличаться от остальных, например более сильным здравоохранением, поэтому в других местах эффект может оказаться больше или меньше.",
      ],
      what_changed: null,
    },
  },
};
