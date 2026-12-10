package api

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/jobs"
	"github.com/defaustok/humanhistory/server/internal/store"
)

// maxEvents is the most implicit events accepted per call.
const maxEvents = 100

type itemJSON struct {
	ID             int64             `json:"id"`
	StoryID        int64             `json:"story_id"`
	InterestID     *int64            `json:"interest_id"`
	InterestLabel  *string           `json:"interest_label"`
	Headline       string            `json:"headline"`
	BottomLine     string            `json:"bottom_line"`
	ForYou         string            `json:"for_you"`
	Next           []feed.Next       `json:"next"`
	WhatChanged    *string           `json:"what_changed"`
	Explainer      string            `json:"explainer"`
	Priority       string            `json:"priority"`
	IsUpdate       bool              `json:"is_update"`
	CreatedAt      time.Time         `json:"created_at"`
	StoryUpdatedAt time.Time         `json:"story_updated_at"`
	SourceCount    int               `json:"source_count"`
	Sources        []feed.SourceLink `json:"sources"`
	Reaction       *string           `json:"reaction"`
	Saved          bool              `json:"saved"`
	Seen           bool              `json:"seen"`
}

func toItem(it feed.Item) itemJSON {
	src := it.Sources
	if src == nil {
		src = []feed.SourceLink{}
	}
	next := it.Next
	if next == nil {
		next = []feed.Next{}
	}
	isUpdate := it.Version > 1
	var changed *string
	if isUpdate {
		changed = nullable(it.WhatChanged)
	}
	return itemJSON{
		ID: it.ID, StoryID: it.StoryID, InterestID: it.InterestID, InterestLabel: it.InterestLabel,
		Headline: it.Headline, BottomLine: it.BottomLine, ForYou: it.ForYou, Next: next, WhatChanged: changed,
		Explainer: it.Explainer, Priority: it.Priority, IsUpdate: isUpdate,
		CreatedAt: it.CreatedAt.UTC(), StoryUpdatedAt: it.StoryUpdatedAt.UTC(), SourceCount: it.SourceCount, Sources: src,
		Reaction: it.Reaction, Saved: it.Saved, Seen: it.Seen,
	}
}

// nullable maps "" to null.
func nullable(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func isNotFound(err error) bool { return errors.Is(err, store.ErrNotFound) }

func (s *Server) listFeed(w http.ResponseWriter, r *http.Request) {
	ctx, id := r.Context(), identity(r)
	q := feed.ListQuery{UserID: id.UserID, Limit: 20}
	interest := r.URL.Query().Get("interest")
	switch interest {
	case "", "all":
		interest = "all"
	case "saved":
		q.Saved = true
	default:
		n, err := strconv.ParseInt(interest, 10, 64)
		if err != nil || n <= 0 {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		q.InterestID = n
	}
	before := r.URL.Query().Get("before")
	if before != "" {
		c, err := feed.DecodeCursor(before)
		if err != nil {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		q.Before = &c
	}
	if v := r.URL.Query().Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 50 {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		q.Limit = n
	}
	p, err := s.Profiles.Get(ctx, id.UserID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if !p.Onboarded() {
		writeError(w, http.StatusConflict, codeOnboarding)
		return
	}
	q.Lang = p.Language

	refreshing := false
	if interest == "all" && before == "" {
		// Opening the feed refreshes it when the last refresh is old enough and something new exists.
		status, err := s.Queue.Refresh(ctx, id.UserID, jobs.OpenGap, "open")
		if err != nil {
			s.Log.Warn("refresh on open", "user", id.UserID, "err", err)
		}
		refreshing = status == jobs.StatusQueued || status == jobs.StatusRunning
	}
	if !refreshing {
		if refreshing, err = s.Queue.Refreshing(ctx, id.UserID); err != nil {
			s.fail(w, r, err)
			return
		}
	}

	items, next, err := s.Feed.List(ctx, q)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	out := make([]itemJSON, 0, len(items))
	for _, it := range items {
		out = append(out, toItem(it))
	}
	var cursor *string
	if next != nil {
		c := next.Encode()
		cursor = &c
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": out, "next_cursor": cursor, "refreshed_at": utc(p.RefreshedAt), "refreshing": refreshing,
	})
}

func (s *Server) counts(w http.ResponseWriter, r *http.Request) {
	var since *time.Time
	if v := r.URL.Query().Get("since"); v != "" {
		t, err := time.Parse(time.RFC3339, v)
		if err != nil {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		since = &t
	}
	n, unread, err := s.Feed.Counts(r.Context(), identity(r).UserID, since)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"new": n, "unread": unread})
}

func (s *Server) refresh(w http.ResponseWriter, r *http.Request) {
	status, err := s.Queue.Refresh(r.Context(), identity(r).UserID, 0, "button")
	if err != nil {
		s.fail(w, r, err)
		return
	}
	switch status {
	case jobs.StatusQueued:
		writeJSON(w, http.StatusAccepted, map[string]string{"status": status})
	case jobs.StatusLimit:
		writeError(w, http.StatusTooManyRequests, codeLimit)
	default:
		writeJSON(w, http.StatusOK, map[string]string{"status": status})
	}
}

func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Events []struct {
			ItemID  int64  `json:"item_id"`
			Kind    string `json:"kind"`
			ValueMs int    `json:"value_ms"`
			URL     string `json:"url"`
		} `json:"events"`
	}
	if !decode(w, r, &body) {
		return
	}
	if len(body.Events) > maxEvents {
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return
	}
	evs := make([]feed.Event, 0, len(body.Events))
	for _, e := range body.Events {
		switch e.Kind {
		case "impression", "open", "dwell", "click":
		default:
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		if e.ItemID <= 0 || e.ValueMs < 0 {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		evs = append(evs, feed.Event{ItemID: e.ItemID, Kind: e.Kind, ValueMs: e.ValueMs, URL: e.URL})
	}
	if err := s.Feed.RecordEvents(r.Context(), identity(r).UserID, evs); err != nil {
		s.fail(w, r, err)
		return
	}
	noContent(w)
}

// dislikeReasons are the accepted dislike reasons.
var dislikeReasons = map[string]bool{"topic": true, "source": true, "story": true, "country": true, "other": true}

func (s *Server) feedback(w http.ResponseWriter, r *http.Request) {
	itemID, ok := pathID(w, r)
	if !ok {
		return
	}
	var body struct {
		Reaction *string `json:"reaction"`
		Reason   string  `json:"reason"`
	}
	if !decode(w, r, &body) {
		return
	}
	reaction, reason := "", ""
	if body.Reaction != nil {
		reaction = *body.Reaction
	}
	switch reaction {
	case "", "like":
	case "dislike":
		reason = body.Reason
		if reason == "" {
			reason = "other"
		}
		if !dislikeReasons[reason] {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
	default:
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return
	}
	ctx, id := r.Context(), identity(r)
	if err := s.Feed.React(ctx, id.UserID, itemID, reaction, reason); err != nil {
		s.fail(w, r, err)
		return
	}
	s.afterExplicit(r, id.UserID)
	noContent(w)
}

func (s *Server) save(w http.ResponseWriter, r *http.Request) {
	itemID, ok := pathID(w, r)
	if !ok {
		return
	}
	var body struct {
		Saved *bool `json:"saved"`
	}
	if !decode(w, r, &body) {
		return
	}
	if body.Saved == nil {
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return
	}
	id := identity(r)
	if err := s.Feed.SetSaved(r.Context(), id.UserID, itemID, *body.Saved); err != nil {
		s.fail(w, r, err)
		return
	}
	if *body.Saved {
		s.afterExplicit(r, id.UserID)
	}
	noContent(w)
}

func (s *Server) hide(w http.ResponseWriter, r *http.Request) {
	itemID, ok := pathID(w, r)
	if !ok {
		return
	}
	id := identity(r)
	if err := s.Feed.Hide(r.Context(), id.UserID, itemID); err != nil {
		s.fail(w, r, err)
		return
	}
	s.afterExplicit(r, id.UserID)
	noContent(w)
}

// afterExplicit enqueues a memo distillation once enough explicit feedback has piled up.
func (s *Server) afterExplicit(r *http.Request, userID string) {
	if err := s.Queue.MaybeDistill(r.Context(), userID); err != nil {
		s.Log.Warn("memo trigger", "user", userID, "err", err)
	}
}
