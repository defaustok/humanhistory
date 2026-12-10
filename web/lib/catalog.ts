import type { Catalog, Language, Style, Topic } from "./api-types";

/**
 * The catalogs from docs/API.md, as the fixture backend serves them. The Go source of
 * truth is server/internal/feed/catalog.go; the live app reads GET /v1/topics.
 */
export const TOPICS: Topic[] = [
  { key: "world", label: { en: "World", ru: "Мир" } },
  { key: "politics", label: { en: "Politics", ru: "Политика" } },
  { key: "conflicts", label: { en: "Conflicts", ru: "Конфликты" } },
  { key: "business", label: { en: "Business", ru: "Бизнес" } },
  { key: "markets", label: { en: "Markets", ru: "Рынки" } },
  { key: "startups", label: { en: "Startups", ru: "Стартапы" } },
  { key: "technology", label: { en: "Technology", ru: "Технологии" } },
  { key: "ai", label: { en: "Artificial intelligence", ru: "Искусственный интеллект" } },
  { key: "science", label: { en: "Science", ru: "Наука" } },
  { key: "space", label: { en: "Space", ru: "Космос" } },
  { key: "health", label: { en: "Health", ru: "Здоровье" } },
  { key: "climate", label: { en: "Climate", ru: "Климат" } },
  { key: "energy", label: { en: "Energy", ru: "Энергетика" } },
  { key: "law", label: { en: "Law", ru: "Право" } },
  { key: "society", label: { en: "Society", ru: "Общество" } },
  { key: "education", label: { en: "Education", ru: "Образование" } },
  { key: "culture", label: { en: "Culture", ru: "Культура" } },
  { key: "entertainment", label: { en: "Entertainment", ru: "Развлечения" } },
  { key: "gaming", label: { en: "Gaming", ru: "Игры" } },
  { key: "sports", label: { en: "Sports", ru: "Спорт" } },
  { key: "cars", label: { en: "Cars", ru: "Автомобили" } },
  { key: "travel", label: { en: "Travel", ru: "Путешествия" } },
  { key: "food", label: { en: "Food", ru: "Еда" } },
  { key: "crypto", label: { en: "Crypto", ru: "Криптовалюты" } },
];

export const STYLES: Style[] = [
  {
    key: "brief",
    label: { en: "Brief", ru: "Коротко" },
    description: { en: "Facts first, two or three sentences.", ru: "Сначала факты, две-три фразы." },
  },
  {
    key: "context",
    label: { en: "Context", ru: "С контекстом" },
    description: { en: "Background and what it means.", ru: "Предыстория и что это значит." },
  },
  {
    key: "simple",
    label: { en: "Simple", ru: "Просто" },
    description: { en: "Plain words, terms explained.", ru: "Простые слова, термины объяснены." },
  },
  {
    key: "story",
    label: { en: "Story", ru: "История" },
    description: { en: "Narrative, with the human angle.", ru: "Повествование, через людей." },
  },
];

export const LANGUAGES: Language[] = [
  { code: "en", name: "English" },
  { code: "ru", name: "Русский" },
  { code: "uk", name: "Українська" },
  { code: "es", name: "Español" },
  { code: "de", name: "Deutsch" },
  { code: "fr", name: "Français" },
  { code: "pt", name: "Português" },
  { code: "it", name: "Italiano" },
  { code: "pl", name: "Polski" },
  { code: "tr", name: "Türkçe" },
  { code: "ar", name: "العربية" },
  { code: "zh", name: "中文" },
  { code: "ja", name: "日本語" },
];

export const CATALOG: Catalog = { topics: TOPICS, styles: STYLES, languages: LANGUAGES };

export const TOPIC_KEYS = new Set(TOPICS.map((t) => t.key));
export const STYLE_KEYS = new Set(STYLES.map((s) => s.key));
export const LANGUAGE_CODES = new Set(LANGUAGES.map((l) => l.code));
