# Klectr Site — Design Document

Locked design decisions for the klectr.dev placeholder site. Update this file
when a decision changes; the site should never drift from it silently.

## Purpose

Business landing page for klectr.dev. Klectr is presented as an independent
software studio — contract engineering plus own products — not a personal
page. The founder's name appears only in the Team section at the bottom.
Minimal, fast, no backend.

## Layout

- **Header:** brand lockup left (K tile + "Klectr" wordmark, links to #top),
  nav right: Contract, Products, Team, `help@klectr.dev` mailto.
- **Hero:** two-column split — text left, mascot right. Max width 1200px,
  vertically centered in the viewport. Eyebrow: "Independent software
  studio". H1 states the value prop ("Software that ships."). Sub explains
  what Klectr is. CTA: "Start a project" (mailto with subject). Below 900px
  it stacks to one column: text block first (headline → sub → CTA), mascot
  below; nav links collapse to the email link only. Eyebrow tracking drops
  to `0.18em` so it fits one line. Below 600px the Embedded engineering card
  stacks its icon above the text.
- **Contract:** eyebrow + "An engineer on your team" + lede. ONE wide card
  ("Embedded engineering") — deliberately not a service menu. Positioning
  (his words, Oct 8 2026): he is an augment-type 1099 contract developer
  who joins companies and brings expertise in, NOT a full software
  consulting shop. Never re-add "Product builds" / "Technical consulting"
  cards or anything that reads as project-based consulting.
- **Products:** eyebrow + "Built by Klectr" + lede ("tools I built to solve
  problems in my own life — now you can use them too"), product grid
  (Zimer card with the timer mock).
- **Team:** eyebrow + "Who's behind it" + lede, team cards with round avatar
  photo, name, role, one-line bio. Founder listed here, not in the hero.
- **Contact band:** centered panel — "Let's talk" + open-inbox copy +
  "Get in touch" white-pill CTA (mailto subject "Work inquiry").
- **Footer:** `© 2026 Klectr` left; right: `Mastodon` link (`rel="me"` to
  `https://fosstodon.org/@TristonArmstrong`, for Mastodon profile
  verification — keep it) then `klectr.dev`. No personal name in visible text.

## Color (dark mode)

- **Background:** pure black `#000`, with two whisper-quiet radial washes —
  green `rgba(34,197,94,0.10)` top-right, purple `rgba(139,92,246,0.10)`
  bottom-left. The page must read as black, not tinted. Washes use
  `background-attachment: fixed` so the backdrop is one continuous canvas —
  no hard break between sections.
- **Text:** white `#fff` for the headline; body copy `rgba(255,255,255,0.65)`;
  footer `rgba(255,255,255,0.6)` (raised from 0.45 to pass WCAG AA).
- **Accent green** `#4ade80` (mascot green, brightened for dark backgrounds):
  the `TRISTON ARMSTRONG` eyebrow and the CTA hover glow.
- **Green-black** `#0c1a13`: K tile fill. CTA is *not* green-black — see below.
- **CTA:** white pill, black text. Hover lifts (`scale(1.04)`) with a green
  glow `rgba(74,222,128,0.35)`.
- **K tile:** `#0c1a13` fill with a `1px rgba(255,255,255,0.14)` ring so the
  mark reads against the black background.
- **Mascot aura:** green `0.22` + purple `0.16` radial glow behind the mascot.
  Functional, not decorative — it keeps the mascot's black hoodie from
  melting into the background.
- `color-scheme: dark` is declared so scrollbars and form controls match.

## Typography

- System font stack only (`-apple-system, "Segoe UI", Roboto, …`). No
  webfonts — the page is a single file and must work fully offline.
- **Display:** weight 800, `-0.055em` tracking, `clamp(3.75rem, 8.5vw, 7.5rem)`.
- **Eyebrow:** `0.85rem`, weight 700, `0.28em` letterspacing, uppercase, green.
- Geometry stays round and friendly: 12px tile radius, pill CTA.

## Products

- A `Products` section sits between the hero and the footer (same 1200px
  max-width, same side padding). Eyebrow in the standard eyebrow style.
- Cards live in a responsive grid (`auto-fill, minmax(min(340px,100%),1fr)`),
  left-aligned; future products tile into the row.
- Each product is a classic image card linking to the product: visual on
  top (16/10) showing a small stylized mock of the product's UI — never a
  logo floating in empty space, never stock imagery — then name (1.4rem,
  700) and a one-line tagline (muted). No URL row: the whole card is the
  link; hover lift + visual scale signal it.
- Card: tonal `rgba(255,255,255,0.03)` fill, 20px radius, no border; hover
  deepens to `0.06` and lifts `translateY(-4px)`.
- Zimer card visual: mini timer UI in Zimer's dark + pumpkin `#fb923c`
  language — live dot, project name, running time, progress bar, two
  entry rows. Tagline `Time tracking for invoicing.`, links to
  `https://zimer.klectr.dev`.
- Card accents are themed per product via `--accent` / `--accent-rgb`
  custom properties on `.product-card` (default pumpkin); modifiers
  `.accent-green` and `.accent-violet` re-theme the shot glow, mock dot,
  progress fill, and row bars.
- Zlern card (`.accent-green`, `#4ade80`): mini lesson-plan UI — "This
  week" header, week progress bar, subject rows with done checks.
  Tagline `Homeschool planning for families.`, links to
  `https://zlern.com`.
- Zlorb card (`.accent-violet`, `#a78bfa`): mini daemon-status UI —
  "zlorb / watching" header, watched-repo rows with status labels.
  Tagline `Auto-pull and build for your git repos.`, links to
  `https://zlorb.klectr.dev`.
- Zlab card (`.accent-blue`, `#38bdf8`): mini canvas UI — "Brainstorm /
  100%" header over scattered sticky-note blocks (`.mock-canvas` /
  `.note`). Tagline `Infinite canvas for notes, shapes, and images.`,
  links to `https://zlab.klectr.dev`.
- Zotebook card (`.accent-purple`, `#c084fc`, a brightened take on
  Zotebook's `#7A4FBA`): mini file-list UI — "~/notes / 12 files" header,
  Markdown file rows with edit times. Tagline `A plain editor for folders of
  Markdown files.`, links to `https://zotebook.klectr.dev`.
- Zwisper card (`.accent-lavender`, `#b4befe`, from Zwisper's own palette):
  mini dictation-pill UI — "Dictating / ⌥ Space" header, an accent waveform
  (`.mock-wave`), and a quoted transcript row marked "pasted". Tagline
  `Local-only dictation and meeting notes.`, links to
  `https://zwisper.klectr.dev`.
- Thai Resources card (`.accent-rose`, `#fb7185`): NOT an app — it's
  Triston's "my Thai resources for reading Thai" site. Mini lesson-index
  UI — "Thai resources / Week 5" header, rows for the free primer, weekly
  worksheet PDF, and lesson archive. Name `Thai Resources`, tagline
  `My resources for learning to read Thai.`, links to
  `https://thai.klectr.dev`.
- Zandbox card (`.accent-amber`, `#fbbf24`): the lab itself in miniature
  (`.mock.mock-flush` — the panel padding is removed so the mini UI fills
  it edge to edge): "Zandbox / :8935" header, a story sidebar with the
  filter field and an active story, and a stage frame holding a primary
  button, a ghost button, and status chips. Tagline `A component lab for
  Bun + HTMX projects.`, links to `https://zandbox.klectr.dev`.

## Mascot
- Asset: `mascot.webp` (920px, ~60 KB) served via `<picture>` with `mascot.png` (1024px transparent PNG, ~670 KB) as fallback — green alien in a black
  hoodie with the K mark, laptop, and UFO.
- Placement: right hero column, max 460px wide (340px on mobile).
- Treatment: soft green/purple aura behind it; gentle 6s float loop
  (`translateY(-10px)`); all motion off under `prefers-reduced-motion`.
- The mascot is the brand's friendly face. Palette decisions harmonize with
  it (greens, dark tones, purple/blue accents) without letting it take over
  the minimal design.

## Logo

- **Primary mark:** white geometric "K" on a black rounded square
  (`logo-a.png`, 1600px). Used for the header tile and cut into the favicon.
- **Favicon:** `favicon.png` (64px, transparent corners) +
  `apple-touch-icon.png` (180px), both cut from `logo-a`.
- **Explorations** (kept in repo, not in use): `logo-b.png` (angular
  continuous-stroke K), `logo-c.png` (negative-space K).

## Motion

- **Entrance:** staggered rise — `translateY(24px)` + fade over `0.7s` with
  `cubic-bezier(0.22,1,0.36,1)`, 80ms stagger: header → eyebrow → headline →
  sub → CTA → mascot → footer.
- **Mascot:** infinite gentle float (see above).
- Everything disabled under `prefers-reduced-motion`.
- **Focus:** every link gets a 2px `--leaf` `:focus-visible` outline (4px offset).

## Copy (locked)

- Eyebrow: `Triston Armstrong`
- H1: `Klectr`
- Sub: `Everything I ship.`
- CTA: `Get in touch` → `mailto:help@klectr.dev`
- Header link: `help@klectr.dev` → `mailto:help@klectr.dev`
- Footer: `© 2026 Triston Armstrong` / `klectr.dev`

## Technical

- One static `index.html` plus PNG assets. No build step, no JavaScript,
  no external requests.
- Served by nginx from `/var/www/klectr` on the VPS (`klectr.dev` +
  `www.klectr.dev`; Cloudflare terminates HTTPS at the edge, Flexible to
  origin port 80). The existing `invoice.klectr.dev` block is unrelated —
  do not touch it.
- Repo: `tristonarmstrong/klectr-site` (private). VPS deploy is manual;
  keep `/var/www/klectr` in sync with `main`.
- `DESIGN.md` lives in the repo only — it is intentionally **not** deployed
  to the VPS, so it never becomes public at `klectr.dev/DESIGN.md`.
