---
name: gusteau
description: "Use whenever building or changing any front end (a page, a screen, a component, styles, a UI of any stack), whenever the user asks for a design system, tokens, a style guide, a consistency audit, \"the design sheet\" or \"/gusteau\" on an app (including one already built without a sheet), and whenever they give feedback on how something looks or how it works (what happens on a click, what it asks, loading, errors, undo, where things are, \"UX\"). Read it BEFORE writing UI code. Drives the gusteau loop: the user's taste brief first, build to the project's tokens, keep a design sheet of every piece the app has (real components, atomic levels, a note, a verdict and a thread per item; an existing app gets a full inventory first), show how the app works as flows, answer the user's notes on it, and turn what they say into their taste, in UX and UI, per project and across projects."
---

# gusteau

gusteau keeps the user's design taste and hands it to you: how things should
work (UX), how they should look (UI), and which look carries which behaviour.
Every front end gets
a **design sheet**: one page that shows everything the UI is made of, from its
tokens to its pages, and how it works, job by job. Each item is the real component, drawn by the real
stylesheet, with sample data. The user gives each item a verdict ("Looks right",
"Change it", "Discuss") and notes. You answer those notes and act on them.
Every note is also evidence of the user's taste. You record that taste in their
words, and gusteau weighs it across projects.

Work through the steps below in order on any front-end task. They are the job,
not extras: a UI change without the sheet changing with it is unfinished.

## 0. gusteau is reachable

```sh
command -v gusteau && gusteau | grep -q "sheet init" || echo "needs install"
```

If it's missing or too old to have `sheet`, install it from source, which is
always current:

```sh
git clone https://github.com/justin06lee/gusteau ~/code/github.com/justin06lee/gusteau 2>/dev/null
make -C ~/code/github.com/justin06lee/gusteau        # builds, installs ~/.local/bin/gusteau and this skill
```

`bun add -g gusteau` also works once a release with `sheet` and `review` is
published. Use the CLI. Don't register the MCP server on the user's behalf: it
would add tools to every session in every project. The README describes it for
anyone who wants it.

## 1. Start of every front-end session

```sh
gusteau review      # notes and verdicts left on the sheet since the last session
gusteau brief       # the user's taste, this project's prefs, tokens, components, what was turned down
```

Run `review` first. Notes the user left while no session was open are waiting
there, and handling them is part of this session (step 5). Read the whole
brief, and build to it so the user doesn't have to correct the result:

- **How it works** is what they want to happen, by moment (waiting, failing,
  undoing…). "shows as" under a behaviour is the look that carries it here. It
  ends with the moments nothing is settled for.
- **How it looks** is their taste in looks everywhere.
- **For every <type>** is their taste for this type of thing: a website, an
  app, a harness. The types are their own (`gusteau types`).
- **This project** holds what this project settled.
- **Drawn from <project>** is another of their projects this one borrows from.
- **Tried and turned down** lists attempts the user rejected.

A pref that ends "see <project>:<file>" points at where it is already done
right. Open that file before building the same thing.

### What it is, and what it is like

```sh
gusteau type                          # what this project is; gusteau type set <name> says so
gusteau type add <name> --is "<what it is>"   # a new type, when the user names one ("this is a harness")
gusteau like <project>                # another of their projects' whole taste, by name
gusteau like <project> --keep         # and keep it in this project's brief
gusteau projects                      # the projects known, by name
```

A project with no type gets only global taste, so set one: ask the user if it
isn't plain from what they are building. When they say "like <project>", "the
way <project> does it", or name one of their projects as the look to follow,
run `gusteau like <project>` (one platform: `<project>:desktop`). It prints
that project's tokens, everything they said of it, what they turned down, and
where its code and design sheet are. Read the real components there before
copying the look. `gusteau init "<request>" --like <project>` starts a new
project from that one's colors, fonts, corners and motion.

### The first time: read what they have already said

When the user asks to build their taste from their history, or gusteau is new
on this machine and they want it to know them, `gusteau mine` gathers every
prompt they ever wrote to a coding agent, by project. Read
`references/mining.md` and follow it: it is how the database starts full
instead of empty.

If the project has no `.gusteau/`:

- **A new front end:** `gusteau init "<what the user asked for, in their words>"`
  (`--type <type>` when the request doesn't say what it is; `--like <project>`
  when they named one to follow). It writes tokens with a few steps per scale (5 space, 3 radii, 4 type sizes;
  more when the request asks for room) and a font choice with its reason.
- **An existing front end with its own styles:** run `gusteau init`, then fit
  the tokens to what the project already uses, so its real scale is the token
  source. Then run `gusteau check`. Report how many values are off the scale and
  the worst offenders. **Sweep them onto the scale only when the user asks.**
  Cutting eleven steps to five is a design decision made with the user, not a
  mechanical fix. Then give it its sheet: **the adoption pass** in step 3. It
  is not optional, and it is the bulk of the job.

### More than one platform

When the product ships on more than one platform (a website and a desktop app
and a mobile app), each platform gets **its own** tokens, design sheet, review
Never merge them into one sheet.

```sh
gusteau init "<request>" --platforms web,desktop,mobile   # or later: gusteau platform add <name> --dir <its code folder>
gusteau platform list
gusteau brief --platform mobile                            # every command takes --platform, or runs from the platform's folder
```

A platform's tokens are the product's brand at its own scale: desktop gets
smaller type, denser space and pointer-sized controls; mobile gets thumb-sized
targets. Work on one platform at a time, with its own brief and sheet. Taste
said on one platform is recorded for that platform. When two platforms agree,
gusteau makes it the product's taste, and `learn` says so; tell the user.

## 2. Settle how it works, then build to the tokens

Behaviour comes first. For each thing the change lets someone do, name the
moments it goes through (a form: enter, respond, wait, fail), and take each
from the brief's **How it works**. Where nothing is settled,
`gusteau moments <name>` has what a design must answer and the UI that usually
carries it; say in your reply which ones you answered yourself.
`gusteau map` has the whole mapping. Read `references/ux.md` before your first
time.

- Export the tokens into the app (`gusteau export --out <styles>/tokens.css`,
  or `--format ts`), or keep the project's own token source (a `:root` block, a
  Tailwind theme) in step with `.gusteau/tokens.json`. Every size, color and
  duration in a rule is a token. Tailwind arbitrary values (`p-[13px]`) are
  values, not tokens.
- Before building a piece, check whether it already exists: the sheet shows
  everything the app has, and with mycelium (`myc` and a `.mycelium/`)
  `myc search <words>` finds it. Collapse look-alikes into one shared atom.
- Every new piece goes on the sheet in the same change: an `<Item>` with the
  real component. With mycelium, register it too
  (`myc add <slug> <file#Symbol> --level <level>`) and use its slug as the
  item's id.
- When the user has drawn or described something, build that. Invent only where
  the drawing is silent, keep inventions small, and list each one in your reply.
- Never add features, badges, helper text or navigation the user didn't ask for.

## 3. The design sheet

The sheet is **the app's own page**, one per platform: a route in the app
(`/design`) that draws every real component with the app's real stylesheet and
sample data, smallest first, each with a note, a verdict and a thread. Everything
the app has is on it, so the user can review the whole app from one page.
mycelium's `myc play` is a component browser, not the sheet. With mycelium, the
sheet's item ids are its slugs, and `gusteau review` still reports what changed
since the user approved it.

```sh
gusteau sheet init            # reads the stack: next, vite, react-bun, html, or swiftui for an Xcode project (--stack to choose)
gusteau sheet audit           # every component, page and icon in the code, and which the sheet doesn't show yet
```

`sheet init` writes the page, its frame, the review endpoint and the review
file, notes them in `.gusteau/project.yaml`, and prints what's left to wire
(the Vite plugin line, the Bun handler, the providers). A SwiftUI app gets a
debug-only screen in the app (`DesignSheet.swift`). `references/sheet.md` has
each stack's wiring and the patterns for what the helpers don't cover: server
components, signed-in pages, a stubbed server.

### The adoption pass: an app that already exists

When `/gusteau` runs on an app built without a sheet, or with a thin one, this
is the job. **A sheet that shows a sample of the app is not done.** It is done
when the audit lists nothing, every item draws the way the app does, and every
item has a note of its own. On a big app that is hours of work. Go level by
level and keep going: don't stop at a representative few, and don't stop to ask
whether to continue.

1. **Inventory.** `gusteau sheet audit` (per platform). It lists every
   exported component, every routed page and every icon, by the level each
   likely sits at. Then add what it can't see. Open the app and walk every
   screen. For each piece, list its states: hover, focus, disabled, selected;
   empty, loading, error; signed in and out; every menu, popover and dialog
   open; every theme; narrow widths. List the CSS-only atoms too: class
   variants such as `.btn.primary` or `.chip.static` in the stylesheet.
2. **Wire it.** `gusteau sheet init`, then do what it prints. Wrap `<Design />`
   in the providers the app's entry uses (store, router, theme, i18n), so
   components draw as they do in the app. Put the app's themes in `THEMES`.
3. **Sample data.** Make a `sample.ts` beside the sheet from the app's own
   types: realistic names, numbers, dates and text, long ones and short ones.
   Stand in for the server (a fake store, stubbed fetches, a fake of the
   backend the app talks to). Nothing on the sheet may reach a server. An action that would send or leave calls `example()` and shows a
   toast.
4. **Fill it, smallest first, every piece.**
   - **Tokens:** rewrite each group's note for this app: what each step is
     for.
   - **Atoms:** every icon by name (`<Icons set={{ … }} />` with the audit's
     list). Every button, chip, field and switch in every variant and state
     (`<State name="disabled">`). CSS-only atoms with their real class names.
   - **Molecules and organisms:** the real components with sample data. What
     opens on a click is shown open on a `<Stage>`: use the component's
     `open`/`inline` prop, else `<Opened click="…">`. Interactive pieces stay
     interactive.
   - **Templates:** each distinct layout as a proportion diagram
     (`<Template columns="256px 1fr">`).
   - **Pages:** every route live (`<Page src="/pricing">`). Frame dynamic
     routes with a real sample (`/articles/<a real slug>`). For pages behind
     sign-in, add a dev-only sample session and a visitor/member/admin
     switch (`references/sheet.md`); never a real account.
5. **A note on every item.** One or two lines on what it is and why it looks
   the way it does, specific to this app. Take the why from the code, its
   comments, the design docs and DECISIONS, and the git log. "A button"
   isn't a note.
6. **Close the gaps.** Run `gusteau sheet audit` until it lists nothing. A piece
   that draws nothing of its own (a provider, analytics, JSON-LD) goes on a
   skip line with why: `// gusteau-sheet-skip: Telemetry, JsonLd — they draw nothing`.
   If the audit says a name the sheet declares hides the app's, import the
   app's under another name.
7. **Then how it works.** `gusteau flows` lists every piece something is done
   with (a form, a removal, something that loads). Walk through each in a
   `<Flow>`, a step at a time, the failing step too, until it lists none.
   `references/ux.md` has the helpers and what to do with what the code
   doesn't say.
8. **Look at all of it.** Open the sheet and go level by level with small
   screenshots, and read the console (`web_logs`). An item that is empty,
   throws, or draws differently from the app isn't done.
9. **Report** the counts ("53 components, 2 pages, 101 icons, 9 flows, all on
   the sheet"), what you skipped and why, and what sample data you invented. On a
   big app, commit level by level.

With platforms, run the pass on each platform's own sheet
(`--platform <name>`), never one merged sheet.

### Keeping it true

- **Item ids** are the piece's slug (mycelium's, when it is there), stable
  across renames, so the threads stay attached.
- A UI change and its sheet change go in the same commit. `gusteau check`
  fails while the sheet misses a piece, an item has no note, or a front end
  has no sheet, and, once it has a flow, while a piece something is done with
  is in none.

Details, the helpers and each stack's wiring are in `references/sheet.md`.

## 4. Check and taste

```sh
gusteau check                 # values that aren't tokens, what a keyboard can't reach, pieces and flows the sheet doesn't show
gusteau taste <page or url>   # the rendered page measured against the user's prefs: how it looks, and how it answers
```

Fix the top item and run again until each passes. A value chosen on purpose
(a brand logo's colors) gets a `gusteau-ignore` comment. Then look at the
sheet and the changed pages yourself, using small screenshots, and do what
you changed once: press it, with the keyboard too, and make it fail.

## 5. Answer the review, and learn from it

`gusteau review` lists each item with notes after your last reply, and each
new verdict. With mycelium, it also lists what changed since the user approved
it, with the files that changed: tell the user, and if they want the old one
back, `myc restore <slug>`. Notes are marked `[praise]` (thanks, nothing to do) or
`[fragment]` (a stray keystroke) when that's all they are. For each item:

1. **Act** on what it asks. "Change it" means change it.
2. **Reply** in its thread:
   `gusteau review reply <item> "<what you changed, and anything you invented>" --applied <pref ids>`.
   `--applied` names the prefs the change was made for. When the user later
   marks the item "Looks right" or praises it, those prefs are confirmed
   automatically. Never edit or delete the user's messages. Change the review
   file only through gusteau.
3. **Record the taste in it.** Read `references/learning.md` before your first
   time. In short:
   - **Most notes are fixes, not taste.** "Slightly less y padding" or "text 12"
     is this item's value. Just do it.
   - **Taste generalises.** "ghost ones feel better", "fade it in, don't
     pop", "way too many sizes, cut it down". Record it in the user's
     words, with their quote and the item:
     ```sh
     gusteau learn --says "<the taste, in their words>" --why "<their reason, if they gave one>" \
       --item <item> --quote "<what they wrote>" --topic <area.idea>
     ```
     `learn` prints similar prefs already kept. When one says the same thing,
     add evidence to it with `--supports <id>` instead of making a new one.
   - **How it works, or how it looks.** "don't make me confirm that" is how it
     works: `--side ux --moment <moment>` with a topic. "make the undo a bare
     word in the toast" is the look that carries it: `--serves <that topic>`. A
     note with both is two prefs, joined that way.
   - **Changes of mind.** Going the other way on a kept pref is
     `--against <id>`. Replacing one is `--says "…" --replaces <id>`: **always**
     pass it when the new taste contradicts one already kept (green → muted, a
     0.14s fade → 0.22s), or the old one stays in the brief and the agent reads
     two orders. Look in `gusteau prefs` first. If `learn` prints `may conflict`
     and it is a change of mind, run `gusteau replace <old id> <new id>`. A pref
     you recorded wrongly (not one they changed their mind about) is put right
     with `gusteau edit <id> --says "…"`, or taken away with `gusteau forget
     <id>`: never edit the YAML by hand. Something
     tried and turned down ("nah, take the ring of text off") is
     `gusteau reject --tried "…" --said "<their words>" --instead "…"`.
   - **Taste said for everything** ("in general", "every project", "from now
     on", in their words, not yours) is `--scope global`. Taste said for a type of thing ("on any
     website", "harnesses should…") is `--scope type` (`--type <type>` when it
     isn't this project's type).
   - **Where it is done right.** When the user approves a piece, or points at
     one as the model, add `--see <file>` (or `<project>:<file>`) to the pref
     it shows, so the next build starts from the real thing.
4. **Tell the user** what you learned, in a line or two at the end of your
   reply. When `learn` or `review` prints `now global taste: …`, say so and
   that one word undoes it (`gusteau demote <id>`). Say the same when something
   is taken out of global taste.

gusteau moves taste up on its own. Taste that two or more projects of one type
agree on, and none went against, becomes that type's. Agreed across types, it
becomes global. Type or global taste that two projects go against is demoted.

## Absence over prohibition

Steer by what you show, not by what you forbid. Record what the user likes, and
what they turned down as it happened (tried / said / went with), never as a
"don't" rule. The brief never names other projects or the saved reference
sheets. A reference look ("make it feel like Linear") comes from
`gusteau ref <name>` when asked for by name.
