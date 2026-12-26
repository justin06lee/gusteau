# Changelog

## 0.9.1

- `learn` no longer warns `may conflict` about prefs that only share filler words ("thing", "works", "nothing else"): sharing those is not sharing a subject.

## 0.9.0

gusteau kept how things look. Now it keeps how they work the same way, and which look carries which behaviour.

- **Every pref has a side:** how it works (`ux`), how it looks (`ui`), or how to work with you (`work`). `learn --side`, or read from its topic. Evidence, the four levels, promotion, changes of mind and `like` are the same for all three. `prefs --side ux|ui|work|unsorted` lists one.
- **Moments.** A behaviour belongs to a moment of using the thing: starting, finding, waiting, failing, undoing and ten more (`gusteau moments`). Each says what a design has to answer there and the UI that usually carries it. `moments add` makes your own.
- **The map from UX to UI.** A look names the behaviour it carries (`learn --serves <topic or moment>`), at its own level, so one behaviour can look one way in every terminal and another in one project. `gusteau map` shows each behaviour with its look, or, where this project has none, how your other projects carry it; `--gaps` lists moments with nothing settled, behaviours with no look, and looks with no behaviour.
- **The brief starts with how it works,** by moment, each behaviour with what it shows as here. What was "Taste" is now "How it looks". How you like to be worked with has its own section.
- **Flows on the design sheet.** `<Flow>` and `<Step>` (React, HTML and SwiftUI) walk through a job step by step with the real pieces, the failing step included, and take a verdict and notes like any item. `gusteau flows` reads the code for every piece something is done with and lists those no flow walks through, and what their code doesn't say: what shows when it fails, whether it can be taken back. Run `sheet init` again on an older sheet to get the helpers.
- **`check` finds behaviour in code:** the browser's own `alert`/`confirm`/`prompt` (`ux.native-dialog`) and click handlers a keyboard can't reach (`ux.keyboard`). Once a sheet has a flow, a piece in none fails too (`flow.missing`, `flow.steps`). **Projects that passed before may have new failures.**
- **`taste` measures behaviour on the page:** buttons that don't answer the pointer, things a keyboard can't reach, unnamed fields, sideways scrolling, layout that jumps, wrapped labels. It also holds the page to platform and type taste, not only project and global.
- **`mine --about ux`** gathers the prompts about how things work into a folder of its own, so a database read for looks can be read again for behaviour. Prompts are marked `(ux)`, `(ui)` or both.
- **One project's taste is in one place.** Taste recorded by a project's name before it had a `.gusteau` stays in gusteau's home until `init`, and every command reads and writes it there. When the project already has some of its own, `init` puts the two together; it used to drop the one from home.
- **`mine` tells more agents and scripts from you:** messages passed on by another agent, notices from the app around the chat, and one prompt sent over and over by a script are marked `(relayed)` or taken off.
- `edit <topic>` changes a topic everywhere it is kept (its side, moment, what it serves, its name). Approving an item confirms the platform and type prefs it was changed for, not only the project's and global ones.
- MCP: `map`, `moments`, `flows`; `learn` and `edit` take `side`, `moment` and `serves`.

## 0.8.0

What reading a few thousand real prompts into a taste database turned up:

- **`gusteau edit <id>`** puts a kept pref right: its wording, topic, reason, alternative, strength, where to look. Its evidence stays. A reworded pref remembers how it was worded, so projects that said it the old way still count as holding it. Giving a pref the topic other projects use moves it up, as recording it would have.
- **`gusteau forget <id>`** takes away a pref or rejection recorded by mistake; what it had replaced comes back. Taste that moved up from projects that still hold it is refused (it would only move up again): `demote` it. **`gusteau rejections`** lists what was turned down, with ids.
- **Where taste holds is read from the user's words.** "everywhere", "in general", "from now on" make a pref global only when they are in the quote; the wording of `--says` counts only when no quote was kept.
- **`mine` keeps the user's words, not agents'.**
  - Notes an agent wrote to itself (a handoff after a compaction, a "while you were away" block, any block a harness opens a prompt with) are taken off.
  - A prompt another agent wrote on the user's behalf is marked `(relayed)`: one that opens "(name, for name)", is set out like a report, or speaks of the user by name (`--me <names>`, remembered after the first run). It counts only where it quotes them.
  - A later run removes the files of projects with nothing left to read.
- **One product is never two projects that agree.** A folder remembered before it became a platform counts as its product, and the folder gusteau's home sits in is no project. `platform add` turns a folder's own taste into the platform's. `projects --prune` forgets folders that became platforms. `projects` tells a profile kept in gusteau's home from a project with no tokens yet, and shows a platform's own type.
- **Taste that moved up keeps up.** A promoted type or global pref takes in what its projects say afterwards (evidence, the projects it is from, strength), instead of staying as it was the day it moved.
- **A long list of taste in the brief is set out by what it is about:** from twelve prefs on, under a heading per topic area.
- `gusteau --version`. An option gusteau doesn't have is one plain line, not a stack trace. The MCP server has `edit` and `forget`, `mine` takes `me`, and it reports the package's version.

## 0.7.0

- **Taste per type of thing you make.** Your own list of types (`gusteau types`; it starts as website, app, terminal; `type add` makes more). A project says what it is (`type set`, `init --type`, or read from the request), and a product's platforms can differ. Taste and rejections are kept per type (`--scope type`), and the brief has a **For every <type>** section.
- **Promotion goes through the type.** Two projects of one type agreeing makes it that type's taste. Across types, or held by two types, it is global.
- **Another project's taste, by name.** `gusteau like <project[:platform]>` prints everything about how that project looks and where its code is. `--keep` puts it in this project's brief, `brief --like` does it once, and `init --like` starts from its colors, fonts, corners and motion. `gusteau projects` lists what is known; `--project <name>` works on one from anywhere.
- **Taste for a project gusteau isn't set up in** is kept in a profile in gusteau's home and moves in on `init`.
- **`gusteau mine`** gathers every prompt you wrote to a coding agent (Claude Code, Codex, Grok, OpenCode, Gemini CLI, ruri), cleaned and grouped by project, for an agent to read your taste out of. `--new` reads only what was said since the last run. The skill's `references/mining.md` is the method.
- `learn --at <day>` dates evidence read from old conversations. `learn --see <file>` points a pref at where it is done right, and the brief passes it on.
- Briefs list taste strongest first. The registry skips temp folders and git worktrees.
- **Changes of mind no longer leave the old pref in the brief:** `learn` lists active prefs it may contradict (`may conflict`) and says to use `--replaces`; `gusteau replace <old> <newer>` (and the `replace` MCP tool) retires one after the fact; the skill, tool descriptions and brief say to pass `--replaces`.

## 0.6.0

What building whole sheets for a real product (a Next site, a Vite desktop app, a SwiftUI iPhone app) turned up:

- **SwiftUI:**
  - **Template:** `sheet init` writes a debug-only `DesignSheet.swift` with the six levels, item, state, symbol, template and phone helpers, and a review box posting to `sheet serve`. It keeps no navigation stack of its own, because a nested one resets.
  - **Audit:** counts generic views, leaves `private` views to their parent, finds SF Symbols handed over any way (`systemImage:`, `symbol:`, ternaries), and reads `…Item(id:, note:)` items.
  - **Check:** reads Swift paddings, spacings, corners and font sizes.
- **`sheet serve`:** `--host` (a real phone can reach it), and `sheet --help`.
- **A sheet in several files:** every code file in the sheet's own folder is part of it, `sheet init` keeps the files project.yaml lists, and Next's design route is listed with the sheet.
- **`check` leaves the sheet's own files alone:** their sample values aren't the app's.
- **The audit says when a name the sheet declares hides the app's piece** (the sheet's `Sheet`, a helper called `Search`), and how to fix it.
- **React template:**
  - **Next:** passes Next's lint (no state set in an effect, pictures allowed as `<img>`), and hands server components in through `server`.
  - **Guards:** fixed overlays and modal dialogs stay in their item, and focus, `scrollIntoView` and autofocus don't scroll the sheet.
  - **Pieces:** `State` takes `full`.
  - **Tokens:** read Tailwind v4 (`:host`, `--spacing` steps, no `--tw-*`).
- **The frame's sizes are fixed** (a 1240px sheet, 360px columns, 96px icon cells) instead of following the app's spacing.
- **The skill and references:** patterns for server components, signed-in pages, a stubbed server, and Vite's own entry on sample data.

## 0.5.1

- The AGENTS.md snippet calls the sheet the app's own page and points agents at `gusteau sheet audit`.

## 0.5.0

- **The design sheet covers the whole app.** `gusteau sheet audit` reads the code for everything a sheet must show and says what it doesn't show yet:
  - **Components:** React, Vue, Svelte, SwiftUI.
  - **Pages:** Next, SvelteKit and Astro routes, and HTML pages.
  - **Icons:** the app's own, from icon libraries, and SF Symbols.

  Each comes with the level it likely sits at. `check` fails while a front end has no sheet, the sheet misses a piece, or an item has no note. The skill's new adoption pass takes an app that's already built to a whole sheet: inventory, wiring, sample data, every piece level by level, a note on each, and a look at all of it.
- **The sheet is the app's own page again, with mycelium too.** 0.4's `myc play` stood in for it and showed only what was registered. `sheet init` takes out a 0.4 `sheetBy: mycelium`. mycelium still supplies item ids and "changed since you approved".
- `sheet init` reads the stack from `package.json` and wires the sheet in:
  - **Next** (`--stack next`): a dev-only `/design` route and an `/api/design/*` route handler.
  - **Vite** (`--stack vite`): `design.html` and a dev-server plugin.
  - **React on Bun** and **HTML**: as before.

  It imports the app's own stylesheets. A native app is told where its sheet goes.
- The sheet template has helpers: `State`, `Stage`, `Opened`, `Icons`, `Template`, `Page`, `example()` and `THEMES`. A note is required on every item. Tokens are grouped by value, so any naming works. The sheet draws in the browser only, so a server render (Next) doesn't break it.
- The sheet's frame takes the platform's tokens under its own names (`--d-*`), so it never collides with the app's variables.
- The review handler uses `node:fs`, so it runs under Node, Next and Vite as well as Bun.
- Folders skipped when reading code: `.worktrees`, `.claude`, `.mycelium`, `coverage`, `.svelte-kit`, `.astro`, `.turbo`, `.vercel`, `.output`, `Pods`, `DerivedData`, `.build`.

## 0.4.0

- **The component library is retired.** `gusteau component add | search | list`, `.gusteau/components/`, the MCP tools `component_search` and `component_add`, and `check`'s library checks are gone. [mycelium](https://github.com/justin06lee/mycelium) (`myc`) keeps a project's components: their code, where each sits on the design sheet, and the version the user approved. gusteau keeps the taste, the tokens and the review. A leftover `.gusteau/components/` folder is no longer read and can be deleted.
- With mycelium (`myc` on the PATH and a `.mycelium/`):
  - `sheet init` points at `myc play` as the design sheet.
  - `review` lists what changed since the user approved it, with its files.
  - `check` reports components in the code that aren't on the sheet, and ones with no level.
  - `brief` lists the sheet's components by level and what changed.
- Keeping the new version of a changed component is an approval, so it confirms the preferences the change was made for.

## 0.3.1

- Font traits and moods match whole words. A booking app is no longer a book.
- The design sheet loads the chosen fonts (`fonts.css`), and its token cards are easier to read.
- `review` prints local times.

## 0.3.0

- A design per platform (web, desktop, mobile): each with its own tokens, sheet and review, and the brand at its form's scale.

## 0.2.0

- Design sheets (`sheet init`, `sheet serve`), the review loop (`review`, `review reply`), taste learned from evidence with automatic promotion, and the `gusteau` skill.
