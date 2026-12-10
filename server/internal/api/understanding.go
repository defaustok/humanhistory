package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/defaustok/humanhistory/server/internal/briefing"
	"github.com/defaustok/humanhistory/server/internal/explain"
	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/jobs"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/localize"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
)

// explainerJSON is the Explainer of docs/API.md.
type explainerJSON struct {
	ItemID   int64  `json:"item_id"`
	StoryID  int64  `json:"story_id"`
	Version  int    `json:"version"`
	Headline string `json:"headline"`
	feed.Explainer
	WhatChanged *string           `json:"what_changed"` // shadows the embedded field: null on a first version
	SourceCount int               `json:"source_count"` // as on the card: distinct outlets covering the story
	Sources     []feed.SourceLink `json:"sources"`
	UpdatedAt   time.Time         `json:"updated_at"`
}

type briefingStoryJSON struct {
	StoryID  int64  `json:"story_id"`
	ItemID   *int64 `json:"item_id"`
	Headline string `json:"headline"`
}

type forceJSON struct {
	Title       string              `json:"title"`
	Explanation string              `json:"explanation"`
	Trend       string              `json:"trend"`
	Stories     []briefingStoryJSON `json:"stories"`
}

// briefingJSON is the Briefing of docs/API.md.
type briefingJSON struct {
	InterestID int64       `json:"interest_id"`
	Title      string      `json:"title"`
	Summary    string      `json:"summary"`
	Forces     []forceJSON `json:"forces"`
	Changed    []string    `json:"changed"`
	Watch      []string    `json:"watch"`
	StoryCount int         `json:"story_count"`
	UpdatedAt  time.Time   `json:"updated_at"`
}

// reader loads the caller's profile; it answers 409 itself and returns nil when onboarding isn't finished.
func (s *Server) reader(w http.ResponseWriter, r *http.Request) *profile.Profile {
	p, err := s.Profiles.Get(r.Context(), identity(r).UserID)
	if err != nil {
		s.fail(w, r, err)
		return nil
	}
	if !p.Onboarded() {
		writeError(w, http.StatusConflict, codeOnboarding)
		return nil
	}
	return p
}

// target is the language and style a reader's views are written in.
func target(p *profile.Profile) localize.Target {
	l, _ := feed.LanguageByCode(p.Language)
	st, _ := feed.StyleByKey(p.Style)
	return localize.Target{Lang: l.Code, Style: st.Key}
}

// pending starts the work a reader waits for and answers 202: "deferred" when the budget has put it off to the
// next UTC day, "preparing" otherwise.
func (s *Server) pending(w http.ResponseWriter, r *http.Request, budget llm.Allower, start func() error) {
	if err := start(); err != nil {
		s.fail(w, r, err)
		return
	}
	status := "preparing"
	if err := llm.Gate(r.Context(), budget); errors.Is(err, llm.ErrDeferred) {
		status = "deferred"
	} else if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status": status})
}

func (s *Server) explainer(w http.ResponseWriter, r *http.Request) {
	itemID, ok := pathID(w, r)
	if !ok {
		return
	}
	p := s.reader(w, r)
	if p == nil {
		return
	}
	ctx, id := r.Context(), identity(r)
	card, err := s.Feed.Card(ctx, id.UserID, itemID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	latest, err := explain.Latest(ctx, s.Store.Pool, card.StoryID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if latest == nil {
		s.pending(w, r, s.Deep, func() error {
			if feed.Requested(card.ExplainRequestedAt, s.now()) {
				return nil
			}
			return s.Queue.Explain(ctx, card.StoryID, jobs.PriorityReader)
		})
		return
	}
	t := target(p)
	view, err := localize.ExplainerView(ctx, s.Store.Pool, card.StoryID, latest.Version, latest.Content, t)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if view == nil {
		k := localize.Key{Kind: localize.KindExplainer, ID: card.StoryID, Version: latest.Version}
		s.pending(w, r, s.Gov, func() error {
			return s.Queue.Localize(ctx, k, []localize.Target{t}, jobs.PriorityReader)
		})
		return
	}
	sources, err := s.Feed.SourcesByArticles(ctx, latest.ArticleIDs)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, explainerJSON{
		ItemID: card.ID, StoryID: card.StoryID, Version: latest.Version, Headline: card.Headline, Explainer: *view,
		WhatChanged: nullable(view.WhatChanged), SourceCount: card.SourceCount, Sources: sources, UpdatedAt: latest.CreatedAt.UTC(),
	})
}

func (s *Server) briefing(w http.ResponseWriter, r *http.Request) {
	interestID, ok := pathID(w, r)
	if !ok {
		return
	}
	p := s.reader(w, r)
	if p == nil {
		return
	}
	ctx, id := r.Context(), identity(r)
	in, err := s.Profiles.Interest(ctx, interestID)
	if err == nil && in.UserID != id.UserID {
		err = store.ErrNotFound
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	scope := briefing.Scope(in)
	requested, err := briefing.Viewed(ctx, s.Store.Pool, scope)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	latest, err := briefing.Latest(ctx, s.Store.Pool, scope)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	now := s.now()
	if latest == nil || now.Sub(latest.CreatedAt) > briefing.Window {
		s.requestBriefing(w, r, scope, requested)
		return
	}
	t := target(p)
	view, err := localize.BriefingView(ctx, s.Store.Pool, latest.ID, latest.Content, t)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if view == nil {
		k := localize.Key{Kind: localize.KindBriefing, ID: latest.ID}
		s.pending(w, r, s.Gov, func() error {
			return s.Queue.Localize(ctx, k, []localize.Target{t}, jobs.PriorityReader)
		})
		return
	}
	cards, err := s.Feed.StoryCards(ctx, id.UserID, latest.StoryIDs)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, briefingJSON{
		InterestID: in.ID, Title: feed.InterestLabel(in.Kind, in.TopicKey, in.Label, t.Lang), Summary: view.Summary,
		Forces: forces(*view, cards), Changed: view.Changed, Watch: view.Watch, StoryCount: len(latest.StoryIDs),
		UpdatedAt: latest.CreatedAt.UTC(),
	})
}

// requestBriefing answers for a scope without a current briefing: 204 when there is too little news to write one,
// else it asks for one (unless a request is in progress) and answers 202.
func (s *Server) requestBriefing(w http.ResponseWriter, r *http.Request, scope string, requested *time.Time) {
	ctx, now := r.Context(), s.now()
	area, err := briefing.Resolve(ctx, s.Store.Pool, scope)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	cands, err := briefing.Candidates(ctx, s.Store.Pool, area, now)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if len(cands) < briefing.MinStories {
		noContent(w)
		return
	}
	s.pending(w, r, s.Deep, func() error {
		if feed.Requested(requested, now) {
			return nil
		}
		return s.Queue.Brief(ctx, scope, jobs.PriorityReader)
	})
}

// forces links each force's stories to the reader's cards; a story without a card shows its localized title.
func forces(b feed.Briefing, cards map[int64]feed.StoryCard) []forceJSON {
	titles := map[int64]string{}
	for _, t := range b.StoryTitles {
		titles[t.StoryID] = t.Title
	}
	out := make([]forceJSON, 0, len(b.Forces))
	for _, f := range b.Forces {
		fj := forceJSON{Title: f.Title, Explanation: f.Explanation, Trend: f.Trend, Stories: make([]briefingStoryJSON, 0, len(f.StoryIDs))}
		for _, id := range f.StoryIDs {
			st := briefingStoryJSON{StoryID: id, Headline: titles[id]}
			if c, ok := cards[id]; ok {
				st.ItemID, st.Headline = &c.ItemID, c.Headline
			}
			fj.Stories = append(fj.Stories, st)
		}
		out = append(out, fj)
	}
	return out
}
