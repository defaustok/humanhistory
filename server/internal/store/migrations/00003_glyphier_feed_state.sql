-- +goose Up
-- When the user's feed was last curated (drives the 15-minute open-the-feed rule and "fresh" answers).
ALTER TABLE profiles ADD COLUMN refreshed_at timestamptz;

-- What a card was based on, so a grown story can produce an update card (version + 1).
ALTER TABLE feed_items
  ADD COLUMN basis_article_count int NOT NULL DEFAULT 0,
  ADD COLUMN basis_analyzed_at   timestamptz;

-- Story deletes cascade through feed_items; prune checks "story has no feed items".
CREATE INDEX feed_items_story_idx ON feed_items (story_id);
-- Candidate selection scans recently analyzed stories.
CREATE INDEX stories_analyzed_idx ON stories (analyzed_at DESC) WHERE analysis IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS stories_analyzed_idx;
DROP INDEX IF EXISTS feed_items_story_idx;
ALTER TABLE feed_items DROP COLUMN IF EXISTS basis_analyzed_at, DROP COLUMN IF EXISTS basis_article_count;
ALTER TABLE profiles DROP COLUMN IF EXISTS refreshed_at;
