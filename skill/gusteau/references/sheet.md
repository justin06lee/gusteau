# Building the design sheet

The sheet is one page with everything a front end is made of, smallest first.
It is where the user reviews the design, so it has to be the truth: the real
components, the real stylesheet, token values read as they stand, and all of
it. `gusteau sheet audit` says what the code has that the sheet doesn't show.

## Where it lives

It is the app's own page, so it draws with the app's stylesheet, providers and
fonts. `gusteau sheet init` reads the stack from `package.json`, and
`--stack` overrides:

| stack | what it writes | to open it |
| --- | --- | --- |
| `next` | `src/design/Design.tsx` (a client component), `app/design/page.tsx`, `app/api/design/[...path]/route.ts`. Both answer "not found" in a production build. | `/design` on the dev server |
| `vite` | `src/design/Design.tsx`, `main.tsx`, `vite-plugin.ts`, and `design.html` at the root. The plugin is for the dev server only. | add `designSheet()` to `vite.config` plugins; `/design.html` |
| `react-bun` | `design/Design.tsx` and `review-handler.ts` | mount the handler first in the server's fetch, then route `/design` to `<Design />` |
| `html` | `design/sheet.html`, plus `tokens.css` for a new site | `gusteau sheet serve` (127.0.0.1:4747), or link it from the site |

Every stack also gets `sheet.css`, the sheet's own frame, and `fonts.css`. The
frame's values are the platform's tokens under names of its own (`--d-*`), so
they never meet the app's variables. `review-handler.ts` uses
web-standard Request/Response and `node:fs`, so the same file runs in Bun,
Node, a Next route handler or a Vite dev server. The endpoint is three routes:
GET and POST `/api/design/review`, and GET `/api/design/shot`.

- **Another stack** (Vue, Svelte, Astro): start from the HTML template's
  structure, or port `Design.tsx`'s frame. Mount `handleReview` in whatever
  serves the dev build. `gusteau sheet audit` reads `.vue` and `.svelte`
  components, SvelteKit and Astro routes, and HTML sheets
  (`data-item`, `data-note`).
- **A native app** (SwiftUI, Compose): a debug-only screen in the app,
  showing the real views in the same six levels, with every SF Symbol it uses
  by name. Its review box posts to `gusteau sheet serve --platform <name>` on
  the development machine. List its files in project.yaml (`sheet:`), so the
  audit reads it. It counts `struct …: View` components and
  `systemName:` icons.
- **A product on several platforms:** one sheet per platform
  (`gusteau sheet init --platform <name>`), in that platform's folder. Pages
  are framed at the platform's size (`<Page phone>` is 390 wide).

The review file is `design/review.json` unless `.gusteau/project.yaml` says
otherwise (`review: path`). Its format:

```json
{ "items": { "<id>": { "verdict": "approve" | "change" | "discuss" | null,
  "thread": [{ "author": "you" | "claude", "text": "…", "at": "<ISO>", "images": ["shots/<file>"] }] } } }
```

Pictures pasted into notes are saved under `shots/` beside the file. Read them
when a note refers to one. mycelium may add `approved` to an item; it rides
along untouched.

## The helpers (React)

`Design.tsx` exports them; the HTML sheet has the same as classes.

- `<Item id title note wide?>`: one piece with its review. The note is
  required.
- `<State name="disabled">`: a specimen in one state, with the state's name
  under it. Put every variant and state of an atom side by side.
- `<Stage className="end | center | col | tall">`: what a menu, popover or
  dialog sits on, with room to open into.
- `<Opened click=".share-anchor > button">`: clicks the control once after it
  mounts, so the menu shows open. Prefer a prop that renders it open (`open`,
  `inline`, `defaultOpen`) when the component has one.
- `<Icons set={{ Search, Plus, X }} size={18} />`: every icon by name. A
  module of the app's own icons: `import * as AppIcons from "../icons"`, then
  `<Icons set={AppIcons} />`.
- `<Template columns="256px 1fr 320px"><i>sidebar</i><i>chat</i><i>inspector</i></Template>`:
  a layout's regions, sized as the page sizes them.
- `<Page src="/pricing" title="Pricing" phone?>`: a page, live, at half size.
- `example()`: shows "This is an example, so nothing was sent". Use it for
  every action that would send something or leave the page.
- `THEMES`: the app's themes, by name, with how the app switches to each. The
  tokens are read again after each switch.

## What goes on it

- **Tokens:** read live from the `:root` custom properties and grouped by what
  each value is: color, type, space, shape, motion and the rest. Write each
  group's note for this app ("4 within a thing, 8 between related things, 16
  inside a card, 24 the gutter, 48 between regions").
- **Atoms:** every icon, by name. Buttons, chips, fields, switches, selects,
  badges, avatars, loaders: every variant and every state. Include CSS-only
  atoms (class variants in the stylesheet) with their real class names.
- **Molecules:** atoms combined into one job: a row, a card, a menu, a
  composer, a labelled value.
- **Organisms:** sections: lists, panels, dialogs, sidebars, headers,
  footers, each with sample data and in each of its states (empty, loading,
  error, full).
- **Templates:** each distinct layout as a proportion diagram.
- **Pages:** every route, live. Dynamic routes get a real sample; signed-in
  pages a sample session.

Things that open on a click are shown open, inline, on a stage that shows what
they sit on. Interactive pieces stay interactive. The user will click them.

## The audit

`gusteau sheet audit` (and `gusteau check`, as `sheet.*` failures) reads:

- **components:** exported PascalCase functions and consts in `.tsx`/`.jsx`,
  `.vue` and `.svelte` files, and SwiftUI views.
- **pages:** Next `app/**/page.tsx` and `pages/`, SvelteKit `+page.svelte`,
  Astro `src/pages`, and a static site's `.html` files. An app's `index.html`
  entry is `/`.
- **icons:** components in an `icons` file or folder or named `…Icon`, icons
  imported from lucide, heroicons, react-icons, tabler, phosphor or radix, and
  SF Symbols.

A component counts as shown when the sheet imports it, by its own name, under
another, or as part of a whole module. A component the sheet only names counts
too, unless the sheet declares that name itself. A page counts when the sheet
frames its route; `[slug]` takes any segment. An icon counts when the sheet
names it. The sheet's own files and the wiring `sheet init` wrote aren't
pieces of the app. The audit finds the sheet from project.yaml's `sheet:` (a
path or a list), else a `Design.tsx`, `DesignSheet.swift` or `sheet.html` in
the code.

A piece that draws nothing of its own is named on a skip line in the sheet,
with why:

```tsx
// gusteau-sheet-skip: Providers, Telemetry — they draw nothing
```

## Keeping it true

- A UI change and its sheet change go in the same commit.
- A new piece gets an item (and with mycelium,
  `myc add <slug> <file#Symbol> --level <level>`). A piece removed from the app
  is removed from the sheet.
- Never draw a picture of a component on the sheet. If the sheet and the app
  can differ, the sheet is lying.
