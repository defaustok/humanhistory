-- +goose Up
-- Glyphier replaces the HumanHistory daily essay. The essay tables go; settings and llm_calls stay.
DROP TABLE IF EXISTS llm_batches, stories, signals, documents, events, days;

-- ---------- auth (better-auth runs in the web app; Go owns the schema) ----------
-- better-auth maps its camelCase fields onto these snake_case columns (web/lib/auth.ts).
-- IDs are generated here (better-auth advanced.database.generateId = false).
CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text NOT NULL UNIQUE,
  email_verified boolean NOT NULL DEFAULT false,
  name           text NOT NULL DEFAULT '',
  image          text,
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE session (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX session_user_idx ON session (user_id);

CREATE TABLE account (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id               text NOT NULL,
  provider_id              text NOT NULL,
  access_token             text,
  refresh_token            text,
  id_token                 text,
  access_token_expires_at  timestamptz,
  refresh_token_expires_at timestamptz,
  scope                    text,
  password                 text,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, account_id)
);
CREATE INDEX account_user_idx ON account (user_id);

CREATE TABLE verification (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier text NOT NULL,
  value      text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verification_identifier_idx ON verification (identifier);

-- ---------- profile ----------
CREATE TABLE profiles (
  user_id         uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  language        text NOT NULL DEFAULT 'en',   -- content + UI language (ISO 639-1)
  country         text NOT NULL DEFAULT '',     -- ISO 3166-1 alpha-2, '' = none
  style           text NOT NULL DEFAULT 'brief',-- brief | context | simple | story
  onboarded_at    timestamptz,
  memo            text NOT NULL DEFAULT '',     -- "what Glyphier has learned about you" (AI-distilled, user-editable)
  memo_updated_at timestamptz,
  last_active_at  timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE interests (
  id           bigserial PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('topic', 'custom')),
  topic_key    text,                              -- set when kind = 'topic' (catalog key)
  label        text NOT NULL,                     -- as the user sees it
  keywords     text[] NOT NULL DEFAULT '{}',      -- custom: resolved search phrases (English)
  concept_uris text[] NOT NULL DEFAULT '{}',      -- custom: Event Registry concept URIs (Wikipedia)
  position     int NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, topic_key, label)
);
CREATE INDEX interests_user_idx ON interests (user_id, position);

-- ---------- shared news layer ----------
CREATE TABLE stories (
  id                     bigserial PRIMARY KEY,
  event_uri              text UNIQUE,               -- Event Registry event (NULL for single-article stories)
  first_seen             timestamptz NOT NULL DEFAULT now(),
  last_seen              timestamptz NOT NULL DEFAULT now(),
  article_count          int NOT NULL DEFAULT 0,
  source_count           int NOT NULL DEFAULT 0,
  langs                  text[] NOT NULL DEFAULT '{}',
  countries              text[] NOT NULL DEFAULT '{}', -- ISO alpha-2 of involved countries (from analysis)
  topics                 text[] NOT NULL DEFAULT '{}', -- catalog keys (from analysis)
  entities               text[] NOT NULL DEFAULT '{}', -- lower-case entity names (from analysis)
  significance           int NOT NULL DEFAULT 0,       -- 0–100 (from analysis)
  analysis               jsonb,                        -- {summary, facts[], why, kind, title}
  analyzed_at            timestamptz,
  analyzed_article_count int NOT NULL DEFAULT 0
);
CREATE INDEX stories_last_seen_idx ON stories (last_seen DESC);
CREATE INDEX stories_topics_idx ON stories USING gin (topics);

CREATE TABLE articles (
  id            bigserial PRIMARY KEY,
  uri           text NOT NULL UNIQUE,                -- Event Registry article URI
  url           text NOT NULL,
  title         text NOT NULL DEFAULT '',
  body          text NOT NULL DEFAULT '',            -- cleared after 14 days
  lang          text NOT NULL DEFAULT '',            -- ISO 639-3 as returned by Event Registry
  source_uri    text NOT NULL DEFAULT '',            -- e.g. bbc.com
  source_title  text NOT NULL DEFAULT '',
  source_rank   int,                                 -- Event Registry importanceRank (lower = more important)
  published_at  timestamptz,
  collected_at  timestamptz NOT NULL DEFAULT now(),
  event_uri     text,
  concepts      jsonb NOT NULL DEFAULT '[]',         -- [{uri,label,type,score}]
  categories    jsonb NOT NULL DEFAULT '[]',
  story_id      bigint REFERENCES stories(id) ON DELETE SET NULL
);
CREATE INDEX articles_story_idx ON articles (story_id);
CREATE INDEX articles_event_idx ON articles (event_uri);
CREATE INDEX articles_collected_idx ON articles (collected_at DESC);

-- ---------- personal layer ----------
CREATE TABLE feed_items (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  story_id    bigint NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  interest_id bigint REFERENCES interests(id) ON DELETE SET NULL,
  version     int NOT NULL DEFAULT 1,               -- >1 = update card for a story the user already had
  headline    text NOT NULL,
  body        text NOT NULL,
  focus       text NOT NULL DEFAULT '',             -- "why this matters to you"
  priority    text NOT NULL DEFAULT 'normal' CHECK (priority IN ('top', 'normal')),
  model       text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  seen_at     timestamptz,
  opened_at   timestamptz,
  dwell_ms    int NOT NULL DEFAULT 0,
  reaction    text CHECK (reaction IN ('like', 'dislike')),
  saved       boolean NOT NULL DEFAULT false,
  hidden      boolean NOT NULL DEFAULT false,
  UNIQUE (user_id, story_id, version)
);
CREATE INDEX feed_items_user_idx ON feed_items (user_id, created_at DESC);

CREATE TABLE feedback_events (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id    bigint REFERENCES feed_items(id) ON DELETE SET NULL,
  story_id   bigint REFERENCES stories(id) ON DELETE SET NULL,
  kind       text NOT NULL,      -- impression | open | dwell | click | like | dislike | unreact | save | unsave | hide | tune
  reason     text,               -- dislike: topic | source | story | country | other
  value      int,                -- dwell ms
  text       text,               -- tune: free text from the user
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_user_idx ON feedback_events (user_id, created_at DESC);

-- Learned per-user weights; key examples: topic 'ai', entity 'openai', source 'bbc.com', country 'UA'.
CREATE TABLE affinities (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('topic', 'entity', 'source', 'country')),
  key        text NOT NULL,
  weight     real NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, key)
);

ALTER TABLE llm_calls DROP COLUMN IF EXISTS day;
ALTER TABLE llm_calls ADD COLUMN user_id uuid REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX llm_calls_user_idx ON llm_calls (user_id, created_at);

-- +goose Down
ALTER TABLE llm_calls DROP COLUMN IF EXISTS user_id;
ALTER TABLE llm_calls ADD COLUMN day date;
DROP TABLE affinities, feedback_events, feed_items, articles, stories, interests, profiles,
  verification, account, session, users;
