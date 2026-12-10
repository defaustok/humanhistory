# Glyphier design language

Owner decision (2026-12-10): Glyphier follows the visual language of resurf.so. We adopt its *style* (light neutral page, light serif display type, Inter UI, soft gray wells, black pill CTAs, quiet motion), not its brand: no Resurf name, logo, copy, illustrations or screenshots. Source material the owner supplied: `~/Downloads/DESIGN (1).md` (token export) and a full-page screenshot; values below were sampled from that screenshot and corrected for contrast.

Intent in one sentence: a calm, precise reading surface where the news is the only loud thing.

## Foundations

### Color (light is the primary theme)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F8F8F7` | `#111110` | page |
| `--well` | `#EFEFEE` | `#1C1C1E` | feature tiles, sidebar, inputs, skeletons |
| `--raised` | `#FFFFFF` | `#232325` | feed cards, menus, dialogs (with `--shadow-1`) |
| `--ink` | `#171614` | `#F4F3F1` | primary text, primary button fill |
| `--ink-2` | `#666664` | `#A9A8A5` | second line of two-tone headlines, secondary text |
| `--muted` | `#6A6967` | `#9C9B98` | meta, captions, counts (AA on `--bg` *and* `--well`) |
| `--hairline` | `rgb(23 22 20 / 0.08)` | `rgb(255 255 255 / 0.08)` | dividers, card rings |
| `--btn-2` | `#EDEDEC` | `#2A2A2C` | secondary button |
| `--focus` | `#171614` | `#F4F3F1` | 2px focus ring, 2px offset |
| `--pink` | `#EC4899` | same | accent dots, interest icons, "new" marker |
| `--orange` | `#F97316` | same | accent dots, interest icons |
| `--green` | `#34C759` | same | "live/updated" dot, success |
| `--red` | `#FF5F57` | same | destructive, error dot |

Accents are for small filled icons, dots and tag backgrounds at ~12% alpha. Never put accent-colored *text* on the light page (it fails AA). The reference page fails AA on 10 of 13 text samples. We don't copy those grays; every text token above passes 4.5:1 on its surface.

### Type

| Role | Family | Size / line | Weight | Tracking |
|---|---|---|---|---|
| Display (hero, section titles) | Source Serif 4, `opsz` 60 | 40–45 / 44–52px (mobile 32/36) | 300 | -0.01em |
| Feed headline | Source Serif 4, `opsz` ~24 | 20–22 / 26–28px | 400 | -0.005em |
| UI heading | Inter | 16 / 24px | 500 | -0.025em |
| Body / card text | Inter | 15 / 24px | 400–450 | -0.006em |
| UI / buttons / sidebar | Inter | 13 / 20px | 500 | -0.01em |
| Caption / meta | Inter | 12 / 18px | 450 | 0 |
| Counters, timestamps | Geist Mono | 10.5–11 / 16px | 400 | 0, tabular |

- The reference uses **Signifier (Klim Type Foundry)**, a commercial font we don't hold a license for. Don't load it. Source Serif 4 (OFL, Google Fonts, variable `opsz` + `wght`, Latin + Cyrillic) at weight 300 and display optical size is the substitute.
- Inter and Geist Mono are OFL. Load all three via `next/font/google` with `latin` + `cyrillic` subsets (the UI ships in EN and RU).
- Two-tone headline pattern: line 1 in `--ink`, line 2 in `--ink-2`, for example "Your news, / chosen for you."

### Space, radius, shadow, motion

- Base unit 2px. Scale: 4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 48, 64, 96.
- Component padding is 14px, gap 8px, and card inner padding 16px (mobile 14px).
- Radius: `--r-sm` 6px (buttons, inputs, chips), `--r-md` 9px (small cards, menus), `--r-lg` 12px (feed cards, tiles), `--r-xl` 14px (large wells, app frame). Buttons are rounded rectangles, not full pills.
- Shadows:
  - `--shadow-1` (raised card) is `inset 0 1px 0 rgb(255 255 255), 0 0 0 0.5px rgb(0 0 0 / .07), 0 6px 18px -8px rgb(0 0 0 / .12)`.
  - `--shadow-3` (popover/dialog) is `0 0 0 .5px rgb(0 0 0 / .12), 0 2px 6px rgb(0 0 0 / .04), 0 16px 40px rgb(0 0 0 / .08), 0 40px 100px rgb(0 0 0 / .10)`.
  - In dark mode, drop the inset highlight and use a `--hairline` ring.
- Motion:
  - Durations: 150ms (hover/press), 200ms (toggles), 300ms (expand, new-items insert), 400–600ms (page-level reveals).
  - Easing is `cubic-bezier(0.4, 0, 0.2, 1)`. Hover animates background, color or transform only.
  - Under `prefers-reduced-motion: reduce`, every animation becomes an instant state change (opacity crossfade ≤150ms at most).
- Icons are filled, 14px (16px in the sidebar), from a single set: Phosphor `weight="fill"` (MIT). Interest icons sit on 20px rounded squares (`--r-sm`) tinted with the interest's accent at 12–14% alpha.

## Layout

- **Landing (`/`):**
  - Small centered top nav (13px `--ink-2` links; "Sign in" as a `--btn-2` button on the right) and an optional small pill above the hero.
  - Two-tone serif hero, then 15px `--muted` subtext of at most 2 lines.
  - Primary CTA: black button, white text, 13px/500, height 34px. Secondary: `--btn-2`.
  - A one-line meta row in 12px `--muted`.
  - A large framed preview of the real app UI (window chrome with three 10px dots `#FF5F57/#FEBC2E/#28C840`, sidebar plus feed), built from components, not a screenshot.
  - A 3-column grid of `--well` tiles. Each has a small UI illustration on top and a 13px/500 title with a 12px `--muted` description at the bottom left.
  - A "how it learns" section, a final CTA, and a footer with small column links.
  - Sections stack in a single column with a centered measure (max 980px; text blocks ≤ 560px), generous vertical rhythm (96–128px between sections), and no page-level card frames.
- **App (`/feed`):**
  - Left sidebar like a desktop library app, 232px, `--well` background (or `--bg` with a hairline divider).
  - Rows are 30px tall, with a 16px filled icon, 13px/500 label and right-aligned Geist Mono count in `--muted`.
  - The active row is a `--raised` pill with `--shadow-1`. Group labels are 11px/600 uppercase-free `--muted`. "+ Add interest" sits at the end.
  - The feed column is centered, max 680px, on `--bg`. Cards are `--raised` with `--shadow-1` and `--r-lg`, with a 12px gap.
  - On mobile (<640px), the sidebar becomes a horizontal chip scroller under a compact header, cards go full-width minus 16px gutters, and the bottom has safe-area padding for the PWA.
- **Feed card anatomy:**
  - Meta row: interest tag (tinted icon square plus 12px label), dot, Geist Mono time, plus a green "Updated" dot when `is_update` is set.
  - Serif headline.
  - The focus line ("For you: …") in 13px/500 `--ink` with a 2px accent bar or a small filled sparkle icon.
  - 15px body.
  - Source chips: favicon 14px plus domain, `--well`, `--r-sm`.
  - Action row of 28px icon buttons (like, dislike with a reason menu, save, hide), quiet until hover.
  - The expanded state reveals the full body. A collapsed card clamps to 3 lines.
- **Onboarding:**
  - A centered single column at most 520px, with a step indicator built from four 2px bars.
  - Options are `--well` tiles that turn `--raised` with `--shadow-1` and a 1.5px `--ink` ring when selected.
  - The style step shows a live sample card per style.

## States (every interactive element)

| State | Look |
|---|---|
| default | as specified |
| hover | background shifts one step (`--btn-2` → `#E4E4E3`; ghost → `--well`). Raised cards lift 1px. 150ms |
| focus-visible | 2px `--focus` ring with 2px offset, never removed |
| active / pressed | scale 0.98 or 1px down, 100ms |
| disabled | 45% opacity, `cursor: not-allowed`, no hover |
| loading | inline 14px spinner or skeleton shimmer on `--well`; width doesn't jump |
| error | `--red` dot plus 12px message under the field; the field ring is red |
| empty | centered 13px `--muted` sentence plus one action |

Long headlines wrap (no truncation in cards; clamp only in the sidebar with an ellipsis). Counts above 99 show "99+".

## Don'ts

- No fake social proof: no "Product of the Day" badges, invented testimonials or user counts.
- No Resurf assets, name or copy. No Signifier.
- No hand-drawn or jittery strokes; all geometry stays precise (still in force from the HumanHistory feedback).
- No accent-colored body text, no gray text below AA, no hidden focus rings.
- No one-off spacing, radius or font sizes outside the scales above.

## QA checklist

- [ ] Every text/background pair in both themes passes AA (axe in Playwright).
- [ ] Tab through landing, sign-in, onboarding and feed: focus is always visible, and the order is logical.
- [ ] Reduced-motion run: no transforms or slides.
- [ ] 375px, 768px and 1280px screenshots, light and dark: no horizontal scroll, and the sidebar becomes chips under 640px.
- [ ] RU locale: Cyrillic renders in all three families (no fallback serif).
