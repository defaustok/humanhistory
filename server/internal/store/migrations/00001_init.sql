-- +goose Up
CREATE TABLE settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One row per UTC day. Status machine:
-- pending → collecting → collected → briefing → briefed → ready → writing → published
-- (failed at any step; 'draft' = written by `eval`, never public).
CREATE TABLE days (
  day                    date PRIMARY KEY,
  mode                   text NOT NULL DEFAULT 'backfill',
  status                 text NOT NULL DEFAULT 'pending',
  last_error             text,
  attempts               int  NOT NULL DEFAULT 0,
  significance           smallint,
  significance_rationale text,
  quiet_day              boolean,
  tags                   text[],
  title                  text,
  summary                text,
  essay                  text,
  story_refs             bigint[],
  dossier                jsonb,
  dossier_tokens         int,
  writer_model           text,
  prompt_version         text,
  cost_usd               numeric(10,4) NOT NULL DEFAULT 0,
  collected_at           timestamptz,
  published_at           timestamptz,
  updated_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX days_status_idx ON days (status, day DESC);

-- Wikipedia "Current events" items: the editorial spine.
CREATE TABLE events (
  id          bigserial PRIMARY KEY,
  day         date NOT NULL,
  position    int  NOT NULL,
  section     text NOT NULL,
  topic       text,
  topic_path  text[] NOT NULL DEFAULT '{}',
  text        text NOT NULL,
  wiki_titles text[] NOT NULL DEFAULT '{}',
  cited_urls  text[] NOT NULL DEFAULT '{}',
  UNIQUE (day, position)
);

-- Any text document gathered for a day (Wikipedia revision excerpt, publisher page, archived page).
CREATE TABLE documents (
  id           bigserial PRIMARY KEY,
  day          date  NOT NULL,
  kind         text  NOT NULL,           -- wikirev | publisher | wayback
  url          text  NOT NULL,
  url_hash     bytea NOT NULL,
  title        text,
  domain       text,
  fetch_status text  NOT NULL,           -- ok | blocked_policy | blocked_robots | paywall | gone | thin | error
  word_count   int,
  body         text,
  licence      text,
  revid        bigint,
  meta         jsonb NOT NULL DEFAULT '{}',
  fetched_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (day, url_hash)
);
ALTER TABLE documents ALTER COLUMN body SET COMPRESSION lz4;
CREATE INDEX documents_day_idx ON documents (day, kind);

-- Non-document signals (aggregates only).
CREATE TABLE signals (
  id      bigserial PRIMARY KEY,
  day     date NOT NULL,
  kind    text NOT NULL,                  -- pageviews_top | pageview_spike | hn_story | gdelt_summary
  rank    int,
  payload jsonb NOT NULL
);
CREATE INDEX signals_day_kind_idx ON signals (day, kind);

-- Stories (clusters) for a day.
CREATE TABLE stories (
  id           bigserial PRIMARY KEY,
  day          date NOT NULL,
  key          text NOT NULL,
  label        text NOT NULL,
  section      text,
  origin       text NOT NULL,             -- current_events | pageviews
  event_ids    bigint[] NOT NULL DEFAULT '{}',
  document_ids bigint[] NOT NULL DEFAULT '{}',
  wiki_titles  text[]   NOT NULL DEFAULT '{}',
  coverage     jsonb    NOT NULL DEFAULT '{}',
  brief        jsonb,
  score        real,
  rank         int,
  UNIQUE (day, key)
);
CREATE INDEX stories_day_idx ON stories (day, rank);

-- Cost ledger: every priced API response.
CREATE TABLE llm_calls (
  id                 bigserial PRIMARY KEY,
  day                date,
  stage              text NOT NULL,       -- brief | writer
  model              text NOT NULL,
  batch              boolean NOT NULL DEFAULT false,
  request_id         text,
  input_tokens       int NOT NULL DEFAULT 0,
  cache_write_tokens int NOT NULL DEFAULT 0,
  cache_read_tokens  int NOT NULL DEFAULT 0,
  output_tokens      int NOT NULL DEFAULT 0,
  cost_usd           numeric(12,6) NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX llm_calls_created_idx ON llm_calls (created_at);

-- Message Batches in flight (backfill).
CREATE TABLE llm_batches (
  id            text PRIMARY KEY,
  kind          text NOT NULL,            -- brief | writer
  days          date[] NOT NULL,
  status        text NOT NULL DEFAULT 'in_progress',  -- in_progress | ingested | failed
  est_cost_usd  numeric(10,4) NOT NULL DEFAULT 0,
  request_count int NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  ingested_at   timestamptz
);

-- +goose Down
DROP TABLE llm_batches, llm_calls, stories, signals, documents, events, days, settings;
