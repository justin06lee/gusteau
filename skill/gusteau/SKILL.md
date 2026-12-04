---
name: gusteau
description: "Use whenever building or changing any front end (a page, a screen, a component, styles, a UI of any stack), and whenever the user asks for a design system, tokens, a style guide, a consistency audit, \"the design sheet\", or gives feedback on how something looks. Read it BEFORE writing UI code. Drives the gusteau loop: the user's taste brief first, build to the project's tokens, keep a design sheet of every piece (real components, atomic levels, a verdict and thread per item), answer the user's notes on it, and turn what they say into their taste, per project and across projects."
---

# gusteau

gusteau keeps the user's design taste and hands it to you. Every front end gets
a **design sheet**: one page that shows everything the UI is made of, from its
tokens to its pages. Each item is the real component, drawn by the real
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
brief. The **Taste** section is the user's taste across all projects. **This
project** holds what this project settled. **Tried and turned down** lists
attempts the user rejected.

If the project has no `.gusteau/`:

- **A new front end:** `gusteau init "<what the user asked for, in their words>"`.
  It writes tokens with a few steps per scale (5 space, 3 radii, 4 type sizes;
  more when the request asks for room) and a font choice with its reason.
- **An existing front end with its own styles:** run `gusteau init`, then fit
  the tokens to what the project already uses, so its real scale is the token
  source. Then run `gusteau check`. Report how many values are off the scale and
  the worst offenders. **Sweep them onto the scale only when the user asks.**
  Cutting eleven steps to five is a design decision made with the user, not a
  mechanical fix.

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

## 2. Build to the tokens

- Export the tokens into the app (`gusteau export --out <styles>/tokens.css`,
  or `--format ts`), or keep the project's own token source (a `:root` block, a
  Tailwind theme) in step with `.gusteau/tokens.json`. Every size, color and
  duration in a rule is a token. Tailwind arbitrary values (`p-[13px]`) are
  values, not tokens.
- Components are mycelium's (`myc`), when the project has a `.mycelium/`.
  Before building a piece, check whether it already exists with
  `myc search <words>`. Collapse look-alikes into one shared atom.
- Put each reusable piece on the sheet with
  `myc add <slug> <file#Symbol> --level atom|molecule|organism|template|page`.
  Without mycelium, add an item for it to the sheet yourself.
- When the user has drawn or described something, build that. Invent only where
  the drawing is silent, keep inventions small, and list each one in your reply.
- Never add features, badges, helper text or navigation the user didn't ask for.

## 3. The design sheet

With platforms, pass `--platform <name>`: each platform's sheet lives in its
own folder and shows its own components at its own scale.

**With mycelium** (`myc` on the PATH and a `.mycelium/`), the sheet is
`myc play`. `gusteau sheet init` only notes that in project.yaml. Every
registered component shows live there, each with its verdict and thread. One
that changed since the user approved it shows beside the approved version, for
them to Keep new or Keep old. If they keep the old one, run `myc restore <slug>`.
Without mycelium, gusteau writes the sheet:

```sh
gusteau sheet init --stack react-bun --dir web/design   # a React page to route at /design, and the review handler to mount
gusteau sheet init --stack html                         # one HTML file; `gusteau sheet serve` serves it with the review endpoint
```

`sheet init` notes the sheet's path and its review file in
`.gusteau/project.yaml`. Then make the sheet true to the app:

- **Levels, smallest first.** Tokens (read live from the stylesheet, already
  wired), then atoms, molecules, organisms, templates, and pages as live iframes.
- **Real specimens.** Each item is the project's real component with sample
  data, never a hand-drawn copy. A component that can't be mounted gets its
  real markup and class names. A sample that would call a server or leave the
  page shows a toast ("This is an example, so nothing was sent") instead.
- **Item ids.** Each item's id is the component's slug, as mycelium knows it
  when it is there. With mycelium, `gusteau check` reports components in the
  code that aren't on the sheet, and ones with no level.
- **A note on every item.** One or two lines on what the item is and why it
  looks the way it does.
- **Keep it true.** When the UI changes, the sheet changes in the same commit.

Details and the worked React + Bun example are in `references/sheet.md`.

## 4. Check and taste

```sh
gusteau check                 # values that aren't tokens; with mycelium, pieces missing from the sheet
gusteau taste <page or url>   # the rendered page measured against the user's prefs
```

Fix the top item and run again until each passes. A value chosen on purpose
(a brand logo's colors) gets a `gusteau-ignore` comment. Then look at the
sheet and the changed pages yourself, using small screenshots.

## 5. Answer the review, and learn from it

`gusteau review` lists each item with notes after your last reply, and each
new verdict. With mycelium, it also lists what changed since the user approved
it, with the files that changed: show them both versions on the sheet. Notes are marked `[praise]` (thanks, nothing to do) or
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
   - **Changes of mind.** Going the other way on a kept pref is
     `--against <id>`. Replacing one is `--says "…" --replaces <id>`. Something
     tried and turned down ("nah, take the ring of text off") is
     `gusteau reject --tried "…" --said "<their words>" --instead "…"`.
   - **Taste said for everything** ("in general", "every project", "from now
     on") is `--scope global`.
4. **Tell the user** what you learned, in a line or two at the end of your
   reply. When `learn` or `review` prints `now global taste: …`, say so and
   that one word undoes it (`gusteau demote <id>`). Say the same when something
   is taken out of global taste.

gusteau handles project vs. global on its own. Taste that two or more projects
agree on, and none went against, becomes global. Global taste that two
projects go against is demoted.

## Absence over prohibition

Steer by what you show, not by what you forbid. Record what the user likes, and
what they turned down as it happened (tried / said / went with), never as a
"don't" rule. The brief never names other projects or the saved reference
sheets. A reference look ("make it feel like Linear") comes from
`gusteau ref <name>` when asked for by name.
