# Changelog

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
