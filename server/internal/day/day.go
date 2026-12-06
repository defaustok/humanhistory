// Package day provides helpers for UTC calendar days.
package day

import (
	"fmt"
	"time"
)

// Layout is the canonical date format used in URLs, the API and the database.
const Layout = "2006-01-02"

// Parse parses a yyyy-mm-dd string into a UTC midnight time.
func Parse(s string) (time.Time, error) {
	t, err := time.Parse(Layout, s)
	if err != nil {
		return time.Time{}, fmt.Errorf("bad date %q: %w", s, err)
	}
	return t.UTC(), nil
}

// Of truncates t to its UTC day.
func Of(t time.Time) time.Time {
	t = t.UTC()
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// Format renders a day as yyyy-mm-dd.
func Format(t time.Time) string { return t.UTC().Format(Layout) }

// Yesterday returns the UTC day before now.
func Yesterday(now time.Time) time.Time { return Of(now).AddDate(0, 0, -1) }

// Range returns every day from a to b inclusive, ascending.
func Range(a, b time.Time) []time.Time {
	a, b = Of(a), Of(b)
	var out []time.Time
	for d := a; !d.After(b); d = d.AddDate(0, 0, 1) {
		out = append(out, d)
	}
	return out
}

// End returns the first instant after the day (next midnight).
func End(t time.Time) time.Time { return Of(t).AddDate(0, 0, 1) }

// DaysLeftInMonth counts days from t (inclusive) to the end of its month.
func DaysLeftInMonth(t time.Time) int {
	t = Of(t)
	first := time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
	next := first.AddDate(0, 1, 0)
	return int(next.Sub(t).Hours() / 24)
}

// MonthStart returns the first instant of t's month.
func MonthStart(t time.Time) time.Time {
	t = t.UTC()
	return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
}
