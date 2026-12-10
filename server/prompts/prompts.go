// Package prompts embeds the system prompts of the AI stages.
package prompts

import _ "embed"

// Analyze is the shared story-analysis prompt (Haiku); the topic catalog is appended at runtime.
//
//go:embed analyze.md
var Analyze string

// Curate is the per-user curation prompt (Haiku).
//
//go:embed curate.md
var Curate string

// Memo is the prompt that distills feedback into the user's memo.
//
//go:embed memo.md
var Memo string

// Interest resolves a custom interest label into search keywords and Wikipedia concepts.
//
//go:embed interest.md
var Interest string
