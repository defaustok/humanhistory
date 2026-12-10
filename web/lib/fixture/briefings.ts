import type { Trend } from "@/lib/api-types";

/** A story a briefing cites: a fixture story by key (the reader may have a card for it), or one outside the fixture. */
export type BriefingRef = { key: string } | { story_id: number; headline: string };

export type BriefingCopy = {
  summary: string;
  forces: Array<{ title: string; explanation: string; trend: Trend; stories: BriefingRef[] }>;
  changed: string[];
  watch: string[];
};

/**
 * "Where things stand" per catalog topic. Topics without an entry answer 204 (not enough news yet).
 * `en` and `ru` cite the same refs in the same order; outside stories use ids from 9001 up.
 */
export const BRIEFINGS: Record<string, { en: BriefingCopy; ru: BriefingCopy }> = {
  ai: {
    en: {
      summary:
        "Rules, prices and supply are shaping AI more than new model launches this month: Europe has fixed what model makers owe, free models keep closing on paid ones, and chips are easier to rent outside China but harder to reach inside it.",
      forces: [
        {
          title: "Europe has set the compliance bar",
          explanation:
            "The EU's final code of practice turns the AI Act's broad duties into a checklist for model makers, with fines of up to 3% of turnover from August 2027. Providers will say in the coming weeks whether they sign; either way, the code is now what European customers will ask about.",
          trend: "rising",
          stories: [{ key: "eu-ai-code" }],
        },
        {
          title: "Open models are closing the gap",
          explanation:
            "A free model that fits on one laptop GPU now comes within a few points of last year's best closed systems on coding and maths. Cheaper building blocks push money toward applications, such as warehouse robots that work on ordinary shelves, and limit what paid APIs can charge.",
          trend: "rising",
          stories: [{ key: "open-weights-model" }, { key: "startup-round" }],
        },
        {
          title: "Chip controls tighten, slowly",
          explanation:
            "The Netherlands has matched US licence rules for chipmaking machines, closing a route Chinese buyers used, while Chinese toolmakers report rising orders from domestic fabs. The effect builds over years: China falls further behind on the newest machines but gains a captive market for its own.",
          trend: "steady",
          stories: [
            { key: "chip-export" },
            { story_id: 9002, headline: "Chinese chip-tool makers report rising orders from domestic fabs" },
          ],
        },
        {
          title: "The GPU crunch is easing",
          explanation:
            "Cloud providers say waits for rented AI chips have shortened as new supply comes online. The scarcity is moving from chips to electricity and grid connections, which favours data-centre builders that already have power.",
          trend: "easing",
          stories: [{ story_id: 9001, headline: "Cloud providers shorten waits for rented AI chips" }],
        },
      ],
      changed: [
        "The EU's code of practice is final, so model makers now have a fixed text to sign or reject.",
        "A free model that runs on a laptop GPU has come within a few points of last year's paid leaders on coding and maths.",
      ],
      watch: [
        "Which large model makers sign the EU code in the coming weeks",
        "Independent tests of Mistral's compressed model against the full version",
        "August 2027, when EU fines for the largest model providers can begin",
      ],
    },
    ru: {
      summary:
        "В этом месяце ИИ определяют не столько новые модели, сколько правила, цены и поставки: Европа зафиксировала обязанности разработчиков, бесплатные модели догоняют платные, а чипы проще арендовать за пределами Китая, но сложнее получить внутри него.",
      forces: [
        {
          title: "Европа задала планку соответствия",
          explanation:
            "Итоговый кодекс практик ЕС превращает общие обязанности из AI Act в чек-лист для разработчиков моделей, а с августа 2027 года возможны штрафы до 3% выручки. В ближайшие недели поставщики объявят, подписывают ли они кодекс; так или иначе, именно о нём теперь будут спрашивать европейские клиенты.",
          trend: "rising",
          stories: [{ key: "eu-ai-code" }],
        },
        {
          title: "Открытые модели сокращают отставание",
          explanation:
            "Бесплатная модель, которая помещается на одну ноутбучную видеокарту, отстаёт от прошлогодних закрытых лидеров в коде и математике всего на несколько пунктов. Дешёвые строительные блоки смещают деньги в прикладные продукты — например, в складских роботов для обычных стеллажей — и ограничивают, сколько могут брать платные API.",
          trend: "rising",
          stories: [{ key: "open-weights-model" }, { key: "startup-round" }],
        },
        {
          title: "Экспортный контроль ужесточается, но медленно",
          explanation:
            "Нидерланды выровняли лицензии на станки для производства чипов с правилами США и закрыли лазейку для китайских покупателей, а китайские производители оборудования сообщают о росте заказов от местных фабрик. Эффект копится годами: Китай сильнее отстаёт по новейшим станкам, но получает закрытый рынок для своих.",
          trend: "steady",
          stories: [
            { key: "chip-export" },
            { story_id: 9002, headline: "Китайские производители оборудования для чипов сообщают о росте заказов внутри страны" },
          ],
        },
        {
          title: "Дефицит GPU ослабевает",
          explanation:
            "Облачные провайдеры говорят, что ждать аренды ИИ-чипов стало меньше: заработали новые мощности. Дефицит смещается от чипов к электроэнергии и подключению к сетям, а это выгодно тем строителям дата-центров, у кого электричество уже есть.",
          trend: "easing",
          stories: [{ story_id: 9001, headline: "Облачные провайдеры сокращают ожидание аренды ИИ-чипов" }],
        },
      ],
      changed: [
        "Кодекс практик ЕС утверждён, и у разработчиков моделей теперь есть окончательный текст, который можно подписать или отвергнуть.",
        "Бесплатная модель для ноутбучной видеокарты отстаёт от прошлогодних платных лидеров в программировании и математике лишь на несколько пунктов.",
      ],
      watch: [
        "Какие крупные разработчики подпишут кодекс ЕС в ближайшие недели",
        "Независимые тесты сжатой версии модели Mistral в сравнении с полной",
        "Август 2027 года, когда для крупнейших поставщиков моделей могут начаться штрафы ЕС",
      ],
    },
  },
  science: {
    en: {
      summary:
        "Science this week is about results leaving the lab: a malaria vaccine is cutting child deaths at scale and cheap copies of a blockbuster drug have arrived, while fusion and lunar work advance on engineering rather than headlines.",
      forces: [
        {
          title: "Proven medicines now wait on money",
          explanation:
            "Early data show the R21 vaccine cutting deaths among young children by about a fifth, and the WHO says supply now exceeds 40 million doses a year. With Gavi warning of a funding gap, how many children are reached now depends on donors, not on science or factories.",
          trend: "rising",
          stories: [
            { key: "malaria-vaccine" },
            { story_id: 9003, headline: "Gavi warns of a funding gap for vaccines in 2027" },
          ],
        },
        {
          title: "The GLP-1 price barrier is easing",
          explanation:
            "Semaglutide patents have lapsed in India and Canada, and generics start at about a fifth of the brand price. Access widens there first; in the US and Europe, patents keep prices high into the early 2030s.",
          trend: "easing",
          stories: [{ key: "glp1-generic" }],
        },
        {
          title: "Fusion's bottleneck is moving to materials",
          explanation:
            "A UK tokamak held its plasma for over nine minutes on new tungsten walls, three times its previous record. It still uses far more energy than it makes; the progress is in walls that survive the long runs a power plant needs.",
          trend: "steady",
          stories: [{ key: "fusion-milestone" }],
        },
        {
          title: "The Moon's south pole draws everyone",
          explanation:
            "Europe picked a sunlit ridge near Shackleton crater for its 2031 cargo lander, close to shadowed craters that may hold water ice. Ice is the prize, since it could supply water, oxygen and fuel, which is why US, Chinese and now European plans all converge there.",
          trend: "rising",
          stories: [{ key: "lunar-lander" }],
        },
      ],
      changed: [
        "Real-world data now show the R21 malaria vaccine reducing deaths among young children, not only infections.",
        "Generic semaglutide is on pharmacy shelves for the first time, in India and Canada.",
      ],
      watch: [
        "The WHO's full analysis of the R21 rollout data",
        "The peer-reviewed paper on the UK tokamak's nine-minute run",
        "Whether donors close Gavi's funding gap for 2027",
      ],
    },
    ru: {
      summary:
        "Наука на этой неделе — о результатах, которые выходят из лабораторий: вакцина от малярии снижает детскую смертность в масштабе, появились дешёвые копии препарата-блокбастера, а термоядерные и лунные проекты продвигаются за счёт инженерии, а не громких заявлений.",
      forces: [
        {
          title: "Проверенные лекарства упираются в деньги",
          explanation:
            "Первые данные показывают, что R21 снижает смертность маленьких детей примерно на пятую часть, а ВОЗ говорит, что производство превышает 40 млн доз в год. Gavi предупреждает о нехватке средств, так что охват теперь зависит от доноров, а не от науки или заводов.",
          trend: "rising",
          stories: [
            { key: "malaria-vaccine" },
            { story_id: 9003, headline: "Gavi предупреждает о нехватке средств на вакцины в 2027 году" },
          ],
        },
        {
          title: "Ценовой барьер для GLP-1 снижается",
          explanation:
            "Патенты на семаглутид в Индии и Канаде истекли, и дженерики стоят от пятой части цены оригинала. Доступ там расширяется первым; в США и Европе патенты удержат высокие цены до начала 2030-х.",
          trend: "easing",
          stories: [{ key: "glp1-generic" }],
        },
        {
          title: "Узким местом термояда становятся материалы",
          explanation:
            "Британский токамак удерживал плазму больше девяти минут на новых вольфрамовых стенках — втрое дольше прежнего рекорда. Энергии он по-прежнему тратит гораздо больше, чем даёт; прогресс — в стенках, способных выдержать долгую работу, нужную электростанции.",
          trend: "steady",
          stories: [{ key: "fusion-milestone" }],
        },
        {
          title: "Южный полюс Луны притягивает всех",
          explanation:
            "Европа выбрала освещённый солнцем хребет у кратера Шеклтон для грузового модуля 2031 года — рядом с затенёнными кратерами, где может быть водяной лёд. Лёд — главный приз: из него можно получать воду, кислород и топливо, поэтому туда сходятся планы США, Китая, а теперь и Европы.",
          trend: "rising",
          stories: [{ key: "lunar-lander" }],
        },
      ],
      changed: [
        "Реальные данные показывают, что вакцина R21 снижает не только заражения, но и смертность маленьких детей.",
        "Дженерики семаглутида впервые появились в аптеках — в Индии и Канаде.",
      ],
      watch: [
        "Полный анализ ВОЗ по данным о применении R21",
        "Рецензируемая статья о девятиминутном запуске британского токамака",
        "Закроют ли доноры дефицит бюджета Gavi на 2027 год",
      ],
    },
  },
  space: {
    en: {
      summary:
        "Space this month is about logistics more than launches: refuelling in orbit and the choice of landing sites now set the pace of the return to the Moon.",
      forces: [
        {
          title: "Refuelling moves from theory to test",
          explanation:
            "SpaceX moved about 40 tonnes of liquid oxygen between two Starships in orbit, with lower losses than modelled, the company says. The next tests, with methane and several transfers in a row, will show whether NASA's landing date holds.",
          trend: "rising",
          stories: [{ key: "starship-propellant" }],
        },
        {
          title: "Everyone is heading for the south pole",
          explanation:
            "Europe chose a sunlit ridge near Shackleton crater for its Argonaut lander, and China keeps testing hardware for the crewed landing it plans before 2030. The pole draws them because near-constant sunlight and possible ice make it the easiest place to stay, not just visit.",
          trend: "rising",
          stories: [
            { key: "lunar-lander" },
            { story_id: 9004, headline: "China tests the descent engine of its crewed Moon lander" },
          ],
        },
        {
          title: "Europe's reliance on US rides is easing",
          explanation:
            "Argonaut will let Europe land up to 1.5 tonnes on the Moon on its own schedule, and new European rockets are lining up their first commercial flights. Little changes before the 2030s, but Europe will no longer need a seat on someone else's mission for every lunar plan.",
          trend: "easing",
          stories: [
            { key: "lunar-lander" },
            { story_id: 9005, headline: "Europe's new small rockets line up first commercial launches for 2027" },
          ],
        },
        {
          title: "The landing still hinges on refuelling",
          explanation:
            "NASA's first crewed landing uses a Starship, and its second lander, from Blue Origin, also depends on refuelling in orbit. Until one of them completes a full refuelling campaign, the landing date rests on test schedules that no one outside the two companies controls.",
          trend: "steady",
          stories: [
            { key: "starship-propellant" },
            { story_id: 9006, headline: "Blue Origin completes ground tests of its lunar lander engine" },
          ],
        },
      ],
      changed: [
        "SpaceX has moved propellant between two Starships in orbit; before, transfers had only been tested inside a single ship.",
        "Europe's Argonaut lander now has a landing site, on a ridge near Shackleton crater.",
      ],
      watch: [
        "SpaceX's methane transfer test, the second half of the refuelling demonstration",
        "NASA's next schedule update for the crewed landing",
        "ESA's choice of the first Argonaut payloads",
      ],
    },
    ru: {
      summary:
        "Космос в этом месяце — больше про логистику, чем про запуски: дозаправка на орбите и выбор мест посадки теперь задают темп возвращения на Луну.",
      forces: [
        {
          title: "Дозаправка переходит от теории к испытаниям",
          explanation:
            "SpaceX перекачала около 40 тонн жидкого кислорода между двумя кораблями Starship на орбите, и, по словам компании, потери оказались ниже расчётных. Следующие испытания — с метаном и несколькими перекачками подряд — покажут, удержится ли дата высадки NASA.",
          trend: "rising",
          stories: [{ key: "starship-propellant" }],
        },
        {
          title: "Все летят к южному полюсу",
          explanation:
            "Европа выбрала освещённый солнцем хребет у кратера Шеклтон для модуля Argonaut, а Китай продолжает испытывать технику для пилотируемой высадки, запланированной до 2030 года. Полюс притягивает их потому, что почти постоянное солнце и возможный лёд делают его самым удобным местом, чтобы остаться, а не просто побывать.",
          trend: "rising",
          stories: [
            { key: "lunar-lander" },
            { story_id: 9004, headline: "Китай испытал посадочный двигатель своего пилотируемого лунного модуля" },
          ],
        },
        {
          title: "Зависимость Европы от американских миссий ослабевает",
          explanation:
            "Argonaut позволит Европе доставлять на Луну до 1,5 тонны грузов по собственному графику, а новые европейские ракеты готовятся к первым коммерческим запускам. До 2030-х изменится немногое, но для каждого лунного плана Европе больше не понадобится место на чужой миссии.",
          trend: "easing",
          stories: [
            { key: "lunar-lander" },
            { story_id: 9005, headline: "Новые малые ракеты Европы готовятся к первым коммерческим запускам в 2027 году" },
          ],
        },
        {
          title: "Высадка по-прежнему зависит от дозаправки",
          explanation:
            "Для первой пилотируемой высадки NASA использует Starship, а второй модуль, от Blue Origin, тоже нуждается в дозаправке на орбите. Пока одна из компаний не проведёт полную кампанию дозаправки, дата высадки зависит от графиков испытаний, которые никто за пределами этих двух компаний не контролирует.",
          trend: "steady",
          stories: [
            { key: "starship-propellant" },
            { story_id: 9006, headline: "Blue Origin завершила наземные испытания двигателя своего лунного модуля" },
          ],
        },
      ],
      changed: [
        "SpaceX перекачала топливо между двумя кораблями Starship на орбите; раньше перекачку проверяли только внутри одного корабля.",
        "У европейского модуля Argonaut появилось место посадки — хребет у кратера Шеклтон.",
      ],
      watch: [
        "Испытание SpaceX с перекачкой метана — вторая половина демонстрации дозаправки",
        "Следующее обновление графика NASA для пилотируемой высадки",
        "Выбор ЕКА первых грузов для Argonaut",
      ],
    },
  },
};
