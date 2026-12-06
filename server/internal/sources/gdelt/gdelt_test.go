package gdelt

import (
	"strings"
	"testing"
)

func TestParseTSV(t *testing.T) {
	f := make([]string, 61)
	f[34] = "-3.5"
	f[53] = "IS"
	f[60] = "https://example.com/world/2030/01/02/siege-exampletown-ends"
	short := "a\tb\tc"
	rows, err := parseTSV(strings.NewReader(strings.Join(f, "\t") + "\n" + short + "\n"))
	if err != nil || len(rows) != 1 || rows[0][53] != "IS" {
		t.Fatalf("rows=%v err=%v", rows, err)
	}
}
