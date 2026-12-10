package feed

import (
	"regexp"
	"strings"
)

// Text is a UI string in English and Russian (other UI languages fall back to English).
type Text struct {
	EN string `json:"en"`
	RU string `json:"ru"`
}

// In returns the string for a content language, falling back to English.
func (t Text) In(lang string) string {
	if lang == "ru" && t.RU != "" {
		return t.RU
	}
	return t.EN
}

// Topic is one entry of the fixed topic catalog.
type Topic struct {
	Key   string `json:"key"`
	Label Text   `json:"label"`
	Hint  string `json:"-"` // English scope note for the analysis prompt
}

// Style is a writing style a user picks during onboarding.
type Style struct {
	Key          string `json:"key"`
	Label        Text   `json:"label"`
	Description  Text   `json:"description"`
	Instructions string `json:"-"` // how curation writes in this style (English)
	Sentences    string `json:"-"` // body length, e.g. "2-3"
}

// Language is a content language.
type Language struct {
	Code    string `json:"code"` // ISO 639-1
	Name    string `json:"name"` // endonym
	English string `json:"-"`
	ER      string `json:"-"` // Event Registry ISO 639-3 code; "" when Event Registry can't filter by it
}

// Country is a country users can pick, with its Event Registry location URI.
type Country struct {
	Name string // English name
	URI  string // Event Registry sourceLocationUri / locationUri
}

// Topics is the fixed topic catalog (docs/API.md). Order is the onboarding order.
var Topics = []Topic{
	{"world", Text{"World", "Мир"}, "international affairs, diplomacy, major events abroad"},
	{"politics", Text{"Politics", "Политика"}, "governments, elections, parties, legislation, policy"},
	{"conflicts", Text{"Conflicts", "Конфликты"}, "wars, armed conflicts, terrorism, military affairs, unrest"},
	{"business", Text{"Business", "Бизнес"}, "companies, industries, deals, earnings, labor, trade"},
	{"markets", Text{"Markets", "Рынки"}, "stocks, bonds, currencies, commodities, central banks, macroeconomics"},
	{"startups", Text{"Startups", "Стартапы"}, "startups, venture capital, founders, funding rounds"},
	{"technology", Text{"Technology", "Технологии"}, "software, hardware, internet, telecom, cybersecurity, big tech"},
	{"ai", Text{"Artificial intelligence", "Искусственный интеллект"}, "AI models, AI companies, AI policy and research"},
	{"science", Text{"Science", "Наука"}, "research, discoveries, physics, biology, archaeology"},
	{"space", Text{"Space", "Космос"}, "spaceflight, astronomy, space agencies and companies"},
	{"health", Text{"Health", "Здоровье"}, "medicine, public health, diseases, drugs, healthcare systems"},
	{"climate", Text{"Climate", "Климат"}, "climate change, weather extremes, environment, nature"},
	{"energy", Text{"Energy", "Энергетика"}, "oil, gas, power, renewables, nuclear, energy policy"},
	{"law", Text{"Law & justice", "Право и суд"}, "courts, trials, crime, police, regulation, rights"},
	{"society", Text{"Society", "Общество"}, "social issues, migration, religion, protests, demographics"},
	{"education", Text{"Education", "Образование"}, "schools, universities, students, education policy"},
	{"culture", Text{"Culture", "Культура"}, "arts, books, museums, heritage, fashion, design"},
	{"entertainment", Text{"Entertainment", "Развлечения"}, "film, TV, music, celebrities, streaming"},
	{"gaming", Text{"Gaming", "Игры"}, "video games, game studios, consoles, esports"},
	{"sports", Text{"Sports", "Спорт"}, "sports results, athletes, clubs, tournaments"},
	{"cars", Text{"Cars", "Автомобили"}, "cars, carmakers, electric vehicles, motorsport industry"},
	{"travel", Text{"Travel", "Путешествия"}, "tourism, airlines, airports, destinations, visas"},
	{"food", Text{"Food", "Еда"}, "food, restaurants, agriculture, food prices and safety"},
	{"crypto", Text{"Crypto", "Криптовалюты"}, "cryptocurrencies, blockchain, crypto exchanges and regulation"},
}

// Styles is the writing-style catalog.
var Styles = []Style{
	{
		Key: "brief", Label: Text{"Brief", "Коротко"},
		Description:  Text{"Facts first, 2–3 sentences", "Сначала факты, 2–3 предложения"},
		Instructions: "Lead with the single most important fact. No background unless essential. Short, dense sentences; numbers and names over adjectives.",
		Sentences:    "2-3",
	},
	{
		Key: "context", Label: Text{"Context", "С контекстом"},
		Description:  Text{"Background and what it means", "Предыстория и что это значит"},
		Instructions: "State what happened, then give the background needed to understand it and what it means or what comes next. Calm, explanatory tone.",
		Sentences:    "3-5",
	},
	{
		Key: "simple", Label: Text{"Simple", "Просто"},
		Description:  Text{"Plain words, terms explained", "Простыми словами, термины объяснены"},
		Instructions: "Use plain everyday words and short sentences. Explain every technical term, acronym or institution in a few words. No jargon.",
		Sentences:    "3-5",
	},
	{
		Key: "story", Label: Text{"Story", "История"},
		Description:  Text{"Narrative, human angle", "Повествование, человеческий взгляд"},
		Instructions: "Tell it as a short narrative: open with the people or the moment, then the facts, then why it matters. Vivid but strictly factual, no invented details.",
		Sentences:    "3-5",
	},
}

// Languages is the content-language catalog.
var Languages = []Language{
	{"en", "English", "English", "eng"},
	{"ru", "Русский", "Russian", "rus"},
	{"uk", "Українська", "Ukrainian", "ukr"},
	{"es", "Español", "Spanish", "spa"},
	{"de", "Deutsch", "German", "deu"},
	{"fr", "Français", "French", "fra"},
	{"pt", "Português", "Portuguese", "por"},
	{"it", "Italiano", "Italian", "ita"},
	{"pl", "Polski", "Polish", "pol"},
	{"tr", "Türkçe", "Turkish", "tur"},
	{"ar", "العربية", "Arabic", "ara"},
	{"zh", "中文", "Chinese", "zho"},
	{"ja", "日本語", "Japanese", ""}, // Event Registry's lang filter has no Japanese
}

const wiki = "http://en.wikipedia.org/wiki/"

// Countries maps ISO 3166-1 alpha-2 codes to Event Registry location URIs (English Wikipedia pages).
var Countries = map[string]Country{
	"AE": {"United Arab Emirates", wiki + "United_Arab_Emirates"},
	"AM": {"Armenia", wiki + "Armenia"},
	"AR": {"Argentina", wiki + "Argentina"},
	"AT": {"Austria", wiki + "Austria"},
	"AU": {"Australia", wiki + "Australia"},
	"AZ": {"Azerbaijan", wiki + "Azerbaijan"},
	"BD": {"Bangladesh", wiki + "Bangladesh"},
	"BE": {"Belgium", wiki + "Belgium"},
	"BG": {"Bulgaria", wiki + "Bulgaria"},
	"BR": {"Brazil", wiki + "Brazil"},
	"BY": {"Belarus", wiki + "Belarus"},
	"CA": {"Canada", wiki + "Canada"},
	"CH": {"Switzerland", wiki + "Switzerland"},
	"CL": {"Chile", wiki + "Chile"},
	"CN": {"China", wiki + "China"},
	"CO": {"Colombia", wiki + "Colombia"},
	"CY": {"Cyprus", wiki + "Cyprus"},
	"CZ": {"Czech Republic", wiki + "Czech_Republic"},
	"DE": {"Germany", wiki + "Germany"},
	"DK": {"Denmark", wiki + "Denmark"},
	"EE": {"Estonia", wiki + "Estonia"},
	"EG": {"Egypt", wiki + "Egypt"},
	"ES": {"Spain", wiki + "Spain"},
	"ET": {"Ethiopia", wiki + "Ethiopia"},
	"FI": {"Finland", wiki + "Finland"},
	"FR": {"France", wiki + "France"},
	"GB": {"United Kingdom", wiki + "United_Kingdom"},
	"GE": {"Georgia", wiki + "Georgia_(country)"},
	"GR": {"Greece", wiki + "Greece"},
	"HK": {"Hong Kong", wiki + "Hong_Kong"},
	"HR": {"Croatia", wiki + "Croatia"},
	"HU": {"Hungary", wiki + "Hungary"},
	"ID": {"Indonesia", wiki + "Indonesia"},
	"IE": {"Ireland", wiki + "Republic_of_Ireland"},
	"IL": {"Israel", wiki + "Israel"},
	"IN": {"India", wiki + "India"},
	"IQ": {"Iraq", wiki + "Iraq"},
	"IR": {"Iran", wiki + "Iran"},
	"IT": {"Italy", wiki + "Italy"},
	"JP": {"Japan", wiki + "Japan"},
	"KE": {"Kenya", wiki + "Kenya"},
	"KR": {"South Korea", wiki + "South_Korea"},
	"KZ": {"Kazakhstan", wiki + "Kazakhstan"},
	"LB": {"Lebanon", wiki + "Lebanon"},
	"LT": {"Lithuania", wiki + "Lithuania"},
	"LV": {"Latvia", wiki + "Latvia"},
	"MA": {"Morocco", wiki + "Morocco"},
	"MD": {"Moldova", wiki + "Moldova"},
	"MX": {"Mexico", wiki + "Mexico"},
	"MY": {"Malaysia", wiki + "Malaysia"},
	"NG": {"Nigeria", wiki + "Nigeria"},
	"NL": {"Netherlands", wiki + "Netherlands"},
	"NO": {"Norway", wiki + "Norway"},
	"NZ": {"New Zealand", wiki + "New_Zealand"},
	"PE": {"Peru", wiki + "Peru"},
	"PH": {"Philippines", wiki + "Philippines"},
	"PK": {"Pakistan", wiki + "Pakistan"},
	"PL": {"Poland", wiki + "Poland"},
	"PT": {"Portugal", wiki + "Portugal"},
	"QA": {"Qatar", wiki + "Qatar"},
	"RO": {"Romania", wiki + "Romania"},
	"RS": {"Serbia", wiki + "Serbia"},
	"RU": {"Russia", wiki + "Russia"},
	"SA": {"Saudi Arabia", wiki + "Saudi_Arabia"},
	"SE": {"Sweden", wiki + "Sweden"},
	"SG": {"Singapore", wiki + "Singapore"},
	"SI": {"Slovenia", wiki + "Slovenia"},
	"SK": {"Slovakia", wiki + "Slovakia"},
	"TH": {"Thailand", wiki + "Thailand"},
	"TR": {"Turkey", wiki + "Turkey"},
	"TW": {"Taiwan", wiki + "Taiwan"},
	"UA": {"Ukraine", wiki + "Ukraine"},
	"US": {"United States", wiki + "United_States"},
	"UZ": {"Uzbekistan", wiki + "Uzbekistan"},
	"VN": {"Vietnam", wiki + "Vietnam"},
	"ZA": {"South Africa", wiki + "South_Africa"},
}

var (
	topicByKey = func() map[string]Topic {
		m := make(map[string]Topic, len(Topics))
		for _, t := range Topics {
			m[t.Key] = t
		}
		return m
	}()
	styleByKey = func() map[string]Style {
		m := make(map[string]Style, len(Styles))
		for _, s := range Styles {
			m[s.Key] = s
		}
		return m
	}()
	langByCode = func() map[string]Language {
		m := make(map[string]Language, len(Languages))
		for _, l := range Languages {
			m[l.Code] = l
		}
		return m
	}()
	alpha2 = regexp.MustCompile(`^[A-Z]{2}$`)
)

// TopicByKey looks up a catalog topic.
func TopicByKey(key string) (Topic, bool) { t, ok := topicByKey[key]; return t, ok }

// StyleByKey looks up a style; unknown keys fall back to "brief" with ok=false.
func StyleByKey(key string) (Style, bool) {
	s, ok := styleByKey[key]
	if !ok {
		return styleByKey["brief"], false
	}
	return s, true
}

// LanguageByCode looks up a content language; unknown codes fall back to English with ok=false.
func LanguageByCode(code string) (Language, bool) {
	l, ok := langByCode[code]
	if !ok {
		return langByCode["en"], false
	}
	return l, true
}

// NormalizeCountry upper-cases and validates an ISO 3166-1 alpha-2 code ("" stays "").
func NormalizeCountry(code string) (string, bool) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return "", true
	}
	return code, alpha2.MatchString(code)
}

// CountryName returns the English name for an alpha-2 code, or the code itself when unknown.
func CountryName(code string) string {
	if c, ok := Countries[code]; ok {
		return c.Name
	}
	return code
}
