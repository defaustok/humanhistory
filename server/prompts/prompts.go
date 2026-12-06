// Package prompts embeds the versioned prompt texts.
package prompts

import _ "embed"

// Charter is the writer's system prompt (the narrator's charter). Changing it requires bumping PROMPT_VERSION.
//
//go:embed charter.md
var Charter string

// Brief is Haiku's system prompt for per-story research briefs.
//
//go:embed brief.md
var Brief string

// Research is the system prompt for the web research step (web_search + web_fetch) that runs before the writer.
//
//go:embed research.md
var Research string
