package api

import (
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/profile"
)

// Limits from docs/API.md.
const (
	maxLabelChars = 60
	maxTuneChars  = 300
	reauthWindow  = 15 * time.Minute
)

type userJSON struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Name  string `json:"name"`
}

type profileJSON struct {
	Language      string     `json:"language"`
	Country       string     `json:"country"`
	Style         string     `json:"style"`
	Onboarded     bool       `json:"onboarded"`
	Memo          string     `json:"memo"`
	MemoUpdatedAt *time.Time `json:"memo_updated_at"`
}

type interestJSON struct {
	ID       int64   `json:"id"`
	Kind     string  `json:"kind"`
	TopicKey *string `json:"topic_key"`
	Label    string  `json:"label"`
	Position int     `json:"position"`
}

func toProfile(p *profile.Profile) *profileJSON {
	if p == nil {
		return nil
	}
	return &profileJSON{Language: p.Language, Country: p.Country, Style: p.Style, Onboarded: p.Onboarded(),
		Memo: p.Memo, MemoUpdatedAt: utc(p.MemoUpdatedAt)}
}

func toInterest(in profile.Interest, lang string) interestJSON {
	out := interestJSON{ID: in.ID, Kind: in.Kind, Label: feed.InterestLabel(in.Kind, in.TopicKey, in.Label, lang), Position: in.Position}
	if in.Kind == "topic" {
		k := in.TopicKey
		out.TopicKey = &k
	}
	return out
}

func toInterests(ins []profile.Interest, lang string) []interestJSON {
	out := make([]interestJSON, 0, len(ins))
	for _, in := range ins {
		out = append(out, toInterest(in, lang))
	}
	return out
}

func langOf(p *profile.Profile) string {
	if p == nil {
		return "en"
	}
	return p.Language
}

func (s *Server) getMe(w http.ResponseWriter, r *http.Request) {
	ctx, id := r.Context(), identity(r)
	u, err := s.Profiles.User(ctx, id.UserID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	p, err := s.Profiles.Get(ctx, id.UserID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	ins, err := s.Profiles.Interests(ctx, id.UserID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"user":      userJSON{ID: u.ID, Email: u.Email, Name: u.Name},
		"profile":   toProfile(p),
		"interests": toInterests(ins, langOf(p)),
	})
}

func (s *Server) putProfile(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Language  *string `json:"language"`
		Country   *string `json:"country"`
		Style     *string `json:"style"`
		Onboarded *bool   `json:"onboarded"`
	}
	if !decode(w, r, &body) {
		return
	}
	if body.Language != nil {
		if _, ok := feed.LanguageByCode(*body.Language); !ok {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
	}
	if body.Style != nil {
		if _, ok := feed.StyleByKey(*body.Style); !ok {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
	}
	if body.Country != nil {
		c, ok := feed.NormalizeCountry(*body.Country)
		if !ok {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		body.Country = &c
	}
	ctx, id := r.Context(), identity(r)
	before, err := s.Profiles.Get(ctx, id.UserID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	p, err := s.Profiles.Apply(ctx, id.UserID, profile.Update{Language: body.Language, Country: body.Country, Style: body.Style, Onboarded: body.Onboarded})
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if before != nil && (before.Language != p.Language || before.Country != p.Country || before.Style != p.Style) {
		s.resetRefreshed(r, id.UserID)
	}
	writeJSON(w, http.StatusOK, toProfile(p))
}

// resetRefreshed lets the next feed open curate with the changed preferences right away.
func (s *Server) resetRefreshed(r *http.Request, userID string) {
	if err := s.Profiles.ResetRefreshed(r.Context(), userID); err != nil {
		s.Log.Warn("reset refreshed", "user", userID, "err", err)
	}
}

func (s *Server) listInterests(w http.ResponseWriter, r *http.Request) {
	ctx, id := r.Context(), identity(r)
	p, err := s.Profiles.Get(ctx, id.UserID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	ins, err := s.Profiles.Interests(ctx, id.UserID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"interests": toInterests(ins, langOf(p))})
}

// cleanLabel trims and collapses whitespace; ok is false outside 1–60 characters.
func cleanLabel(s string) (string, bool) {
	s = strings.Join(strings.Fields(s), " ")
	n := utf8.RuneCountInString(s)
	return s, n >= 1 && n <= maxLabelChars
}

func (s *Server) addInterest(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Kind     string `json:"kind"`
		TopicKey string `json:"topic_key"`
		Label    string `json:"label"`
	}
	if !decode(w, r, &body) {
		return
	}
	var key, label string
	switch body.Kind {
	case "topic":
		t, ok := feed.TopicByKey(body.TopicKey)
		if !ok {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		key, label = t.Key, t.Label.EN
	case "custom":
		l, ok := cleanLabel(body.Label)
		if !ok {
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		label = l
	default:
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return
	}
	ctx, id := r.Context(), identity(r)
	in, created, err := s.Profiles.AddInterest(ctx, id.UserID, body.Kind, key, label)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
		s.resetRefreshed(r, id.UserID)
		if in.Kind == "custom" {
			if err := s.Queue.ResolveInterest(ctx, in.ID); err != nil {
				s.Log.Error("enqueue interest resolution", "interest", in.ID, "err", err)
			}
		}
	}
	p, _ := s.Profiles.Get(ctx, id.UserID)
	writeJSON(w, status, toInterest(in, langOf(p)))
}

func (s *Server) deleteInterest(w http.ResponseWriter, r *http.Request) {
	iid, ok := pathID(w, r)
	if !ok {
		return
	}
	id := identity(r)
	if err := s.Profiles.DeleteInterest(r.Context(), id.UserID, iid); err != nil {
		s.fail(w, r, err)
		return
	}
	s.resetRefreshed(r, id.UserID)
	noContent(w)
}

func (s *Server) orderInterests(w http.ResponseWriter, r *http.Request) {
	var body struct {
		IDs []int64 `json:"ids"`
	}
	if !decode(w, r, &body) {
		return
	}
	if len(body.IDs) > 100 {
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return
	}
	if err := s.Profiles.ReorderInterests(r.Context(), identity(r).UserID, body.IDs); err != nil {
		if isNotFound(err) {
			// An ID that isn't one of the user's interests is a bad request, not a missing resource.
			writeError(w, http.StatusBadRequest, codeBadRequest)
			return
		}
		s.fail(w, r, err)
		return
	}
	noContent(w)
}

func (s *Server) getMemo(w http.ResponseWriter, r *http.Request) {
	p, err := s.Profiles.Get(r.Context(), identity(r).UserID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	out := map[string]any{"memo": "", "updated_at": nil}
	if p != nil {
		out["memo"], out["updated_at"] = p.Memo, utc(p.MemoUpdatedAt)
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) putMemo(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Memo *string `json:"memo"`
	}
	if !decode(w, r, &body) {
		return
	}
	if body.Memo == nil || utf8.RuneCountInString(*body.Memo) > feed.MemoMaxChars {
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return
	}
	if err := s.Profiles.SetMemo(r.Context(), identity(r).UserID, strings.TrimSpace(*body.Memo), true); err != nil {
		s.fail(w, r, err)
		return
	}
	noContent(w)
}

func (s *Server) deleteMemo(w http.ResponseWriter, r *http.Request) {
	if err := s.Profiles.ResetMemo(r.Context(), identity(r).UserID); err != nil {
		s.fail(w, r, err)
		return
	}
	noContent(w)
}

func (s *Server) tune(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Text string `json:"text"`
	}
	if !decode(w, r, &body) {
		return
	}
	text := strings.TrimSpace(body.Text)
	if n := utf8.RuneCountInString(text); n == 0 || n > maxTuneChars {
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return
	}
	ctx, id := r.Context(), identity(r)
	if err := s.Feed.Tune(ctx, id.UserID, text); err != nil {
		s.fail(w, r, err)
		return
	}
	if err := s.Queue.DistillMemo(ctx, id.UserID); err != nil {
		s.Log.Error("enqueue memo after tune", "user", id.UserID, "err", err)
	}
	noContent(w)
}

func (s *Server) deleteMe(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ConfirmEmail string `json:"confirm_email"`
	}
	if !decode(w, r, &body) {
		return
	}
	id := identity(r)
	if !strings.EqualFold(strings.TrimSpace(body.ConfirmEmail), id.Email) {
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return
	}
	if s.now().Sub(id.SessionCreatedAt) > reauthWindow {
		writeError(w, http.StatusForbidden, codeReauthRequired)
		return
	}
	if err := s.Profiles.DeleteUser(r.Context(), id.UserID); err != nil {
		s.fail(w, r, err)
		return
	}
	s.Log.Info("account deleted", "user", id.UserID)
	noContent(w)
}
