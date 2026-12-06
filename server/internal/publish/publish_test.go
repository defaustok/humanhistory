package publish

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
)

func TestDayRevalidatesNeighbours(t *testing.T) {
	var got struct{ Tags []string }
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer s3cret" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
	}))
	defer srv.Close()
	r := &Revalidator{URL: srv.URL, Secret: "s3cret"}
	if err := r.Day(context.Background(), "2026-12-04", "2026-12-03", "", "2026-12-05"); err != nil {
		t.Fatal(err)
	}
	want := []string{"day:2026-12-04", "index", "latest", "day:2026-12-03", "day:2026-12-05"}
	if !reflect.DeepEqual(got.Tags, want) {
		t.Fatalf("tags = %v, want %v", got.Tags, want)
	}
}
