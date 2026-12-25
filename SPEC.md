# gusteau spec (v0)

gusteau is the infrastructure behind an agent's design taste. It holds what you
like, sets up each new UI project from it, and gives the agent a short brief
and a check to work against. The harness runs the loop; gusteau supplies the
goal.

## Two layers

| Layer | Where | Holds |
| --- | --- | --- |
| Global | `~/.gusteau/` (or `$GUSTEAU_HOME`) | rules (constraints), taste prefs, primers, reference sheets, internal history |
| Project | `./.gusteau/` | project.yaml (kind, name, where the sheet and review file are), tokens (values), DESIGN.md, DECISIONS.md, prefs, rejections, review-seen.json |
| Platform | `<folder>/.gusteau/` | for a product on several platforms: project.yaml (`platform`, `form`, `product`, `code`), tokens, prefs, rejections, review-seen.json |
| Sheet | `design/` by default (a platform's: under its folder) | the design sheet page, its stylesheet, review endpoint and `review.json`, beside the code |

A product lists its platforms in project.yaml (`platforms: { web: apps/web, ios: apps/ios }`).
A platform's form (`web`, `desktop`, `mobile`) bends rules: desktop body ≥13px and
click targets ≥24px; mobile tap targets ≥44px. `platform add` derives its tokens
from the product's: same colors, fonts, radii and motion; desktop gets body 13 on a
1.2 ratio, space 4 8 12 16 32 and 28px targets; mobile 44px targets; web the
product's scale. Pref and rejection scopes are `global`, `project` (the product, on
every platform) and `platform`. Taste 2+ of a product's platforms agree on becomes
the product's (`scope: project`, `from: [platforms]`); for promotion to global, a
product and its platforms count as one project.

`~/.gusteau/projects.yaml` lists every project gusteau keeps taste for, so
evidence is weighed across them.

Global sets limits, the project picks values. "Spacing sits on a 4px grid" is
global. "Spacing is 4, 8, 12, 20, 32" is the project's.

Between them sits the type: what the user is making, in their own list
(`~/.gusteau/types.yaml`, starting as website, app, terminal; each with what it
is, an optional kind, and words that mean it). A project (or a platform) names
its `type` in project.yaml; that type's taste is `~/.gusteau/types/<type>/prefs.yaml`
and `rejections.yaml`.

Precedence: task request > platform > project > type > global > preset. A `hard` entry at any
layer can't be overridden by a lower-strength one above it.

## Records

A preference:

```yaml
id: p-1a2b3c
says: Hover states change value, never hue
why: Hue shifts read as a different element
instead: Hover that tints the accent toward another color
scope: global | project
strength: hard | strong | lean
tags: [color, interaction]
source: review | decision | manual | promoted
topic: buttons.ghost          # area.idea, shared across projects
side: ux | ui | work          # how it works, how it looks, how to work with them; left out, the topic says
moment: undo                  # on a ux pref: the moment of use it is about
serves: [undo.misclick]       # on a ui pref: the behaviours (topics) or moments it carries
evidence:                     # each time the user showed it
  - { project: bakery, item: atoms-buttons, quote: "ghost ones feel better", at: 2026-11-17 }
  - { project: bakery, item: atoms-buttons, verdict: approve, quote: Looks right, at: 2026-11-18 }
  - { project: atlas, item: spec-shell, against: true, at: 2026-12-01 }
status: active | superseded | demoted
replacedBy: p-…               # when superseded by a change of mind
from: [bakery, atlas]   # the projects whose agreement promoted it
was: [Ghost buttons]    # earlier wordings, after `edit --says`: still the same pref
```

Strength follows the evidence: support is one per entry, less one per
`against`; 2 (or strong words: hate, never, always) is strong, 4 is hard.
`against` brings it back to what the evidence says. A project pref with no
support left is superseded. Inactive prefs stay on file and out of the brief.

Promotion: project prefs are grouped across known projects by topic (or the
same words). A group held in 2+ projects, with no project whose own pref on it
was turned down, becomes global (`source: promoted`) on its own. A global pref
that 2+ projects went against (evidence `against`, or a project pref that
`overrides` it) is demoted. A demoted pref stays down until `promote`. What the
user says as general ("in general", "every project", "from now on") is recorded
global at once: the words are looked for in the quote, and in `says` only when
no quote was kept.

Both carry an optional `kinds: [product, marketing, terminal]`; left out, they
apply to every kind.

A rejection (`rejections.yaml`, global or project):

```yaml
id: r-1a2b3c
tried: Realistic photo jungle
said: lost on execution, not on idea
instead: Drawn paper cut-outs
when: 2026-10-31
scope: global | project
source: review | decision | manual
```

A project's kind (`project.yaml`, `kind: product | marketing | terminal`)
decides which rules bend. Without one, a project is a `product`. A terminal
app drops spacing.grid, type.families, type.body, type.leading, shape.radius,
motion.duration and touch.target; a marketing page lets `taste` pass extra
accent and hue use. A rule with its own `kinds` overrides this table.

A rule (global, `rules.yaml`) is a checkable constraint with an id, a short
statement, and optional numeric bounds (`min`, `max`, `step`).

Components are mycelium's (`myc`), not gusteau's: the component library was retired
in 0.4.0. The design sheet is gusteau's, the app's own page; what it must show comes
from the code (`sheet audit`), not from a registry. With `myc` on the PATH and a
`.mycelium/`, gusteau reads `myc sheet --json` (`items[]` with
`slug, name, level, verdict, approved, changed: { own, other, before }`): `review` and
`brief` list `changed`. Item ids are mycelium's slugs. An approval's snapshot
(`items[id].approved`) passes through the review file. A 0.4 project's
`sheetBy: mycelium` is taken out by `sheet init`.

## Sides, moments and the map

A pref's side is read in this order: `side`; `serves` (ui); `moment` (ux); its
topic's area (`work`, `review`: work; a moment's name or one of its words: ux; a
known look area such as `material`, `motion`, `buttons`: ui). Otherwise it is
treated as ui and listed by `prefs --side unsorted`.

A moment (`~/.gusteau/moments.yaml` over the built-in fifteen: always, start,
find, choose, enter, act, respond, wait, empty, fail, undo, read, ask, interrupt,
return) has `is`, `asks` (what a design must answer there), `usual` (the UI
that usually carries it) and `words` (other names for it). A ux pref with no
moment goes by its topic's area, else `always`.

`serves` holds topics, never ids, so a link means the same in every project; an
id given is stored as its pref's topic, and renaming a topic renames it in every
`serves`. `map` takes every active pref that holds here, groups the ux ones by
moment, and puts under each the looks that serve it, narrowest scope first; a
look that serves a moment is listed under the moment. Gaps: moments with
neither, behaviours with no look, looks that serve a topic no ux pref here has.
Promotion carries `side` and `moment`, and the union of `serves`. Two prefs
conflict only within one side, and a behaviour and its look are never "similar".

## Flows

A flow is a sheet item: `<Flow id title note moments>` with `<Step does then
goes?>` children, HTML `data-item` with `data-flow="<moments>"` and `<li
data-does data-then data-goes>`, SwiftUI `SheetFlow(id:, name:, note:, moments:)`
with `SheetStep`. `flows` reads each component the audit finds for something
done with it: a submit (enter), a removal (undo), a load (wait), a drag or swipe
(act). It counts as walked through when a flow names it (in a step or
in `pieces`). `open` lists what the code gives no answer to: a load with no
failure or empty state, a removal with no undo and no question.
`gusteau-flow-skip: A, B — why` leaves pieces out. `check` reports `flow.missing`
and `flow.steps` (fewer than two steps) only when the sheet has a flow.

## Projects by name

The registry (`~/.gusteau/projects.yaml`) names every product taste is kept
for. Temp folders and git worktrees aren't registered. `--project <name>`
resolves through it; for a project with no `.gusteau/`, `learn`, `reject` and
`type` keep its taste in a profile, `~/.gusteau/projects/<slug>/.gusteau/`
(project.yaml carries `name` and `home`, where its code is). `init` in a
project by that name moves the profile's prefs, rejections and type in and
removes it.

`like <project[:platform]>` prints a project's taste: what it is, tokens,
active prefs (strongest first, with evidence counts and `see`), accepted
decisions, rejections, and where its code, sheet and tokens are. `like --keep`
adds the name to project.yaml `like:`; the brief then carries a "Drawn from"
section per name (type, tokens, prefs, rejections), as does `brief --like`.
`init --like` copies that project's color, font, radius and motion tokens.

## Promotion

Prefs are grouped across products by topic (else by their words). A group
held by two or more products, with none against, moves up: to `type` scope
when every holder is of one type, else to `global`. A group held by two or
more types' own prefs moves to global. A product's platforms count as one
product; a platform with its own type counts for that type. Type or global
taste with evidence against from two or more projects is demoted.

A product is a registered folder that is not a temp folder, a git worktree, a
platform of another product, or the folder gusteau's home sits in. A folder
registered before it became a platform counts as its product.

A promoted pref (`source: promoted`) keeps up: each time promotion runs, the
evidence its group's prefs hold that it doesn't is added, `from` gains new
holders, and strength is derived again. A pref stated at type or global scope
is left as stated.

## Mining

`mine` reads the user's prompts from agent transcripts under the home
folder: Claude Code (`~/.claude*/projects/**/*.jsonl`: `type: user` lines
with no tool result, not sidechain or meta; plus `$CLAUDE_CONFIG_DIR`), Codex
(`~/.codex/sessions/**/*.jsonl`: `UserMessage` items, the folder from
`session_meta`), Grok (`~/.grok/sessions/<encoded folder>/prompt_history.jsonl`),
OpenCode (its SQLite store), Gemini CLI (`~/.gemini/tmp/*/logs.json`) and ruri
(`~/.config/ruri/turns/<chat>/*.md`, the `## User` section). Each prompt is
cleaned of harness blocks (`<system-reminder>`, `<x:y>` tags, command
echoes, any leading block whose tag has a dash or underscore, such as
`<handoff-note>`, and a harness's own restart and carry-on lines), dropped
when it is another agent's message, a bare slash command, or said in a temp
folder, and kept once per project. A prompt is `relayed` (written by another
agent for the user) when it opens `(name, for name)`, has a table, three or
more bold labels or six or more code spans, or contains one of the user's
names (`--me`, kept in `state.json`) outside a path, handle or address. The project is the
repository the folder is in (a worktree counts as its repository; a folder
that is gone is named from its path). A prompt scores 2 when it uses a design
word, 1 when it uses three or more layout words; scored prompts are kept, with
unscored neighbours in the same session up to 400 characters (marked `near`).
It writes `<home>/mine/<project>.md`, `index.md`, `prompts.jsonl` and
`state.json` (`through`: the last day read, where `--new` starts; `me`; `files`:
what this run wrote, which the next run removes first). Words for how things
work score the same way, apart: a prompt is `about` ui, ux or both. `--about ux`
keeps only those and writes to `<home>/mine/ux/`, with its own state.

## Commands

- `types` lists the types; `type` prints this project's; `type set <name>`
  sets it (and the type's kind, if the project has none); `type add <name>
  --is ".." [--kind] [--words]` adds or changes one. `projects` lists known
  projects (`--prune` forgets missing and temp ones; `projects add <name>
  [--dir] [--type]` registers one or makes its profile).
- `learn` takes `--scope type` (`--type <name>` for a type other than the
  project's), `--at <YYYY-MM-DD>` (the day it was said) and `--see <refs>`
  (where it is done right). `reject` takes `--scope type`, `--type`, `--at`.
- `init` takes `--type` (else read from the request by the types' words) and
  `--like <project>`.
- `init` writes a project sheet from the global rules and the request. Scales
  have a few steps: five spaces, three radii, four type sizes; room words add
  two wider spaces and two display sizes. Value
  choices diverge from what earlier projects used; that happens in code, from
  internal history, and is never written into any prompt. Fonts come from a
  small catalog scored by traits the request and global prefs call for; the
  reason is written to DESIGN.md and a proposed decision. Room words widen
  the space and type scales.
- `brief` prints the compact context an agent reads at task time, in this
  order: goal and kind, how it works (every level's ux prefs by moment, each with
  what it shows as, then the moments nothing is settled for), how it looks
  (global ui prefs), the type's, this project (prefs,
  accepted decisions, tokens, components), tried and turned down, the default
  rules' limits on one line (rules the user added, in full), tools.
- `kind [<kind>]` prints or sets the project's kind.
- `platform add <name> [--dir] [--form] [--code]` gives a product a platform;
  `platform list` lists them. `init --platforms a,b,c` adds them as it sets up.
  Every command takes `--platform <name>`; at a product with platforms, `check`
  and `review` run per platform, `sheet init` asks for one.
- `map [<moment or topic>] [--gaps] [--json]`, `moments [<name>]`, `moments add
  <name> --is ".." [--words]`, `flows [--json]`, `sheet template [<stack>]`.
- `reject` records something tried and turned down.
- `learn` records taste as evidence (`--says` in the user's words, `--item`,
  `--quote`, `--topic`; `--supports`, `--against`, `--replaces <id>`), prints
  similar prefs, and reports what became or stopped being global. `--from-project`
  reads DECISIONS.md (and review items with verdict `reject`).
- `prefs` lists kept taste; `rejections` lists what was turned down;
  `candidates` lists groups held back from global; `promote <id>` and
  `demote <id>` move taste by hand.
- `edit <id>` changes a kept pref's `--says`, `--topic`, `--why`, `--instead`,
  `--strength`, `--see`, `--tags` in place (an empty value removes the field),
  keeps its evidence, adds the old wording to `was`, and runs promotion.
  `forget <id>` deletes a pref (reactivating prefs it superseded, clearing
  `overrides` that point at it) or a rejection (`r-…`); it refuses an active
  promoted pref that two or more products still hold. `edit <topic>` changes
  `--side`, `--moment`, `--serves`, `--topic`, `--strength`, `--see` or `--tags` on every active pref with
  that topic, at every level and in every known project.
- `--version` prints the version. An unknown option exits 2 with one line.
- `brief` sets a taste list of twelve or more prefs under `### <topic area>`
  headings (the part of the topic before the dot), areas with one pref and
  prefs with no topic under `### and`.
- `sheet init [--stack next|vite|react-bun|html|swiftui] [--dir <folder>]` writes the
  design sheet as the app's own page, for the stack `package.json` names
  (Next: `src/design/Design.tsx`, a dev-only `app/design/page.tsx` and
  `app/api/design/[...path]/route.ts`; Vite: `src/design/` with `main.tsx`,
  `vite-plugin.ts`, and `design.html` at the root; react-bun: `design/Design.tsx`
  and the handler; html: `design/sheet.html` and `tokens.css`). Each also gets
  the frame's stylesheet (the tokens as `--d-*`), `fonts.css`, the review
  handler and an empty review file (`design/review.json`). It imports the
  stylesheets the app's entry imports, records the sheet and review paths in
  project.yaml (keeping any files it already lists; Next adds its
  `app/design/page.tsx`), and prints what is left to wire. A SwiftUI app (an
  `.xcodeproj` or `Package.swift`) gets `<App>/Design/DesignSheet.swift`, a
  debug-only screen whose review box posts to `sheet serve`. `sheet serve
  [--host]` serves the project and the endpoint, on 127.0.0.1 unless `--host`
  opens it to the network.
- `sheet audit [--json]` reads the code for what a sheet must show: exported
  components (PascalCase functions and consts in .tsx/.jsx, .vue and .svelte
  files, non-private SwiftUI views, generic ones too), pages (Next app/ and pages/, SvelteKit, Astro, static
  .html; an app's index.html entry is `/`) and icons (an icons file or folder,
  `…Icon`, icon-library imports, SF Symbols on any line that hands one over),
  each with a guessed level. It marks each shown or not, from the sheet's
  files (project.yaml `sheet:`, else a Design.tsx / DesignSheet.swift /
  sheet.html in the code, plus every code file in the sheet's own folder):
  imported (any name, or a whole module), or named and not declared by the
  sheet itself (a declared name that hides the app's is reported); a
  page when its route is framed (`[param]` takes a segment); an icon when
  named. `gusteau-sheet-skip: A, B — why` lines leave pieces off on purpose.
  It also lists items with no note and ids used twice. Exit 1 until a sheet
  exists and shows everything.
- `review` lists the user's notes after Claude's last reply and new verdicts,
  marking thanks `[praise]` and stray keystrokes `[fragment]`. A verdict turned
  to approve, or thanks not yet taken in, adds evidence to the prefs the item
  was changed for (from its notes, or named with `reply --applied`).
  `review show <item>`; `review reply <item> "<text>" [--applied ids]` answers
  as Claude.

The review file (`design/review.json`, or `review:` in project.yaml):

```json
{ "items": { "<id>": { "verdict": "approve" | "change" | "discuss" | null,
  "thread": [{ "author": "you" | "claude", "text": "…", "at": "<ISO>", "images": ["shots/<file>"] }] } } }
```

The endpoint: GET and POST `/api/design/review` (`{ id, verdict?, text?, images? }`;
pictures as data URLs, saved under `shots/` beside the file), GET
`/api/design/shot?name=shots/<file>`.
- `ref <name>` returns a saved reference sheet, or `not found`.
  `ref save <name> <file>` stores one written from the template.
- `check` lints code for values that aren't tokens (CSS, JS/TS/JSX/TSX, QML,
  HTML, Vue, Svelte, Swift), skipping the sheet's own files, reports the sheet's gaps (`sheet.none` for a front end
  with no sheet, `sheet.missing`, `sheet.note`, `sheet.duplicate`), the flows'
  (above), and behaviour: `ux.native-dialog` (alert, confirm, prompt that isn't the
  app's own) and `ux.keyboard` (onClick on an element with no role, tabIndex or key
  handler; scrims, aria-hidden and spread props are let be), and
  reports failures ranked by severity plus where each rule is checked (code,
  tokens.json only, the rendered page via `taste`, unchecked). Exit code 1 when
  anything fails, so a loop can run until it passes.
- `taste <page>` renders a page headless (playwright-core) and measures it:
  filled actions, accent uses, all caps, `!`, heavy text, empty space, the
  widest section break, contrast and line length; and behaviour: buttons
  unchanged under the pointer (up to 24, hovered, never pressed; not on mobile),
  clickable elements a keyboard can't reach, unnamed fields, width past the
  window, layout shift, wrapped labels. Preferences set the limits
  by their words; each finding names its preference or rule. Exit code 1 when
  anything fails.
- `export` writes the tokens as CSS custom properties or a TS module, marked
  as generated so `check` skips them.
- `mcp` serves all of the above over stdio.

## Absence over prohibition

What the agent should not do is left out, not forbidden. Briefs never name
other projects, never list the reference library, and never say "don't".
References are reachable only by asking for one by name. Divergence from past
projects is done by the code that generates values, never by instruction.

## Primers

`primers/*.md` are short reminders (elements, principles, typography, color,
layout, UX). The brief leaves them out; the full text is one `primer <name>`
away.
