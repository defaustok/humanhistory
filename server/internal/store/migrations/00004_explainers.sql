-- +goose Up
-- Deep explanations of a story (Opus), written once per story in English and shared by every reader.
-- A re-explain after the story grows adds version + 1 and fills content.what_changed.
CREATE TABLE story_explainers (
  story_id      bigint NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  version       int NOT NULL,
  model         text NOT NULL DEFAULT '',
  content       jsonb NOT NULL,  -- {what_happened, why_it_matters, consequences[], context[], terms[], watch[], unclear[], what_changed}
  article_count int NOT NULL DEFAULT 0,        -- stories.article_count when it was written
  article_ids   bigint[] NOT NULL DEFAULT '{}', -- the articles it was written from (its sources)
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, version)
);

-- Reader-facing explainers: one translation/restyle (Haiku) per language and style, cached.
CREATE TABLE explainer_views (
  story_id   bigint NOT NULL,
  version    int NOT NULL,
  lang       text NOT NULL,
  style      text NOT NULL,
  model      text NOT NULL DEFAULT '',
  content    jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, version, lang, style),
  FOREIGN KEY (story_id, version) REFERENCES story_explainers (story_id, version) ON DELETE CASCADE
);

-- Set when an explain job is queued and cleared when an explainer is saved. Until one exists, the API reports
-- "preparing" for 10 minutes after the request; a failed run leaves it set, so readers re-ask at most that often.
ALTER TABLE stories ADD COLUMN explain_requested_at timestamptz;

-- The outlet's country (English name from Event Registry, '' when unknown): explain picks sources from different
-- countries and languages first.
ALTER TABLE articles ADD COLUMN source_country text NOT NULL DEFAULT '';

-- "Where things stand" per interest scope: 'topic:<key>' (shared) or 'interest:<id>' (a custom interest).
CREATE TABLE briefings (
  id         bigserial PRIMARY KEY,
  scope      text NOT NULL,
  version    int NOT NULL,
  model      text NOT NULL DEFAULT '',
  content    jsonb NOT NULL,                 -- English: {summary, forces[], changed[], watch[]}
  story_ids  bigint[] NOT NULL DEFAULT '{}', -- the stories it was written from
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope, version)
);

CREATE TABLE briefing_views (
  briefing_id bigint NOT NULL REFERENCES briefings(id) ON DELETE CASCADE,
  lang        text NOT NULL,
  style       text NOT NULL,
  model       text NOT NULL DEFAULT '',
  content     jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (briefing_id, lang, style)
);

-- Which scopes readers actually open, so background refreshes only spend on wanted briefings.
CREATE TABLE briefing_scopes (
  scope          text PRIMARY KEY,
  requested_at   timestamptz,  -- a brief job was queued; cleared when a briefing is saved (same rule as explain_requested_at)
  last_viewed_at timestamptz NOT NULL DEFAULT now()
);

-- Cards carry understanding instead of a summary. Old rows keep body/focus, copied into the new columns.
ALTER TABLE feed_items
  ADD COLUMN bottom_line             text NOT NULL DEFAULT '',
  ADD COLUMN for_you                 text NOT NULL DEFAULT '',
  ADD COLUMN next                    jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN what_changed            text,
  ADD COLUMN basis_explainer_version int NOT NULL DEFAULT 0,
  ALTER COLUMN body SET DEFAULT '';
UPDATE feed_items SET bottom_line = body, for_you = focus;

-- Re-triage the last two days once, so candidate stories carry the new `next` consequences. A zero count makes
-- them pending; it cannot fire the fallback update rule, which needs analyzed_article_count >= 2 × the card's basis.
UPDATE stories SET analyzed_article_count = 0
WHERE analysis IS NOT NULL AND NOT analysis ? 'next' AND last_seen > now() - interval '48 hours';

-- +goose Down
ALTER TABLE feed_items
  ALTER COLUMN body DROP DEFAULT,
  DROP COLUMN IF EXISTS basis_explainer_version,
  DROP COLUMN IF EXISTS what_changed,
  DROP COLUMN IF EXISTS next,
  DROP COLUMN IF EXISTS for_you,
  DROP COLUMN IF EXISTS bottom_line;
DROP TABLE IF EXISTS briefing_scopes, briefing_views, briefings, explainer_views, story_explainers;
ALTER TABLE articles DROP COLUMN IF EXISTS source_country;
ALTER TABLE stories DROP COLUMN IF EXISTS explain_requested_at;
