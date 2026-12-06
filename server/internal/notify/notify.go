// Package notify sends operational alerts to Telegram (no-op when unconfigured).
package notify

import (
	"context"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Notifier posts messages to a Telegram chat.
type Notifier struct {
	Token  string
	ChatID string
	Log    *slog.Logger
}

// Send posts a plain-text message; failures are logged, never returned.
func (n *Notifier) Send(ctx context.Context, text string) {
	n.Log.Info("alert", "text", text)
	if n.Token == "" || n.ChatID == "" {
		return
	}
	form := url.Values{"chat_id": {n.ChatID}, "text": {"HumanHistory: " + text}, "disable_web_page_preview": {"true"}}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.telegram.org/bot"+n.Token+"/sendMessage", strings.NewReader(form.Encode()))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		n.Log.Warn("telegram send failed", "err", err)
		return
	}
	_ = resp.Body.Close()
}
