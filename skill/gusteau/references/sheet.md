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
| `swiftui` | `<App>/Design/DesignSheet.swift`, a debug-only screen. Chosen when there's an `.xcodeproj` or `Package.swift`. | open it from the app's entry on a launch argument (`-design`); `gusteau sheet serve` takes its notes |

Every stack also gets `sheet.css`, the sheet's own frame, `flows.css` and
`fonts.css`; React stacks get `flows.tsx` beside `Design.tsx`. The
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
- **A native app** (SwiftUI): `sheet init` writes `DesignSheet.swift`, a
  debug-only screen with the same six levels and helpers (`SheetItem`,
  `SheetState`, `SheetSymbols`, `SheetTemplate`, `SheetPhone`) and a review
  box that posts to `gusteau sheet serve`. A real device can't reach
  127.0.0.1. Run `gusteau sheet serve --host 0.0.0.0` and launch the app with
  `-review http://<mac>.local:4747`. `-design-item <id>` opens one item alone,
  for a screenshot. **Keep no NavigationStack of the sheet's own:** a screen
  with its own stack, pushed inside another stack, resets to its first page;
  the template switches levels itself. Fake the app's model with sample data,
  and make sure a sample account never reaches a real server. Compose and
  other toolkits: port the same screen.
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

## A sheet in several files

A big sheet splits naturally: `Design.tsx`, `levels.tsx`, `sample.ts`. Every
code file in the sheet's own folder (`design/`, `src/design/`, `Design/`) is
part of the sheet. The audit reads them all, and `check` leaves their stand-in
values alone. Files elsewhere (Next's `app/design/page.tsx`) go in
project.yaml's `sheet:` list; `sheet init` keeps the list it finds.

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
- `<Flows>`, `<Flow id title note moments live? pieces?>` and
  `<Step does then goes?>`, from `flows.tsx`: how the app works, a job at a
  time (`ux.md`).
- `example()`: shows "This is an example, so nothing was sent". Use it for
  every action that would send something or leave the page.
- `THEMES`: the app's themes, by name, with how the app switches to each. The
  tokens are read again after each switch.
- `<State name full>`: `full` for a piece as wide as its row (a banner, a
  table).
- **Guards, built in:**
  - A fixed overlay (a scrim, a toast) stays inside its specimen.
  - A modal `<dialog>` on the sheet opens in place, not over the whole sheet.
  - `focus()` and `scrollIntoView` don't scroll the sheet, and a scroll the
    reader didn't ask for (autofocus, a framed page) is undone.

## Patterns the helpers don't cover

- **Server components (Next).** The sheet is a client component, so it can't
  import a server component. Draw those in `app/design/page.tsx` and hand
  them in by name: `<Design server={{ planGrid: <PlanGrid plans={plans} /> }} />`,
  then `{server.planGrid}` in a level. A `server.tsx` beside the sheet can
  build the whole set.
- **Signed-in pages.** Give the dev server a sample session: a route that
  only runs in development and signs in a made-up account (and an admin, if
  the app has one). Frame the page through it, and put a visitor/member/admin
  switch in the sheet's header, the way `THEMES` works. Never point it at a
  real account.
- **The app's own entry on fake data (Vite).** To frame `index.html` with
  sample data, a dev-only `transformIndexHtml` in the sheet's plugin can add
  the sample module before the app's entry when the URL asks for it
  (`/?design`).
- **Stubbing the server.** Patch `fetch` on the sheet so calls to the app's
  API answer from the sample data, and every other call answers "This is the
  design sheet, so nothing was sent".

## The tokens

Tokens are read from every rule on `:root`, `html` or `:host`, including those
inside `@layer` and `@media`. The sheet's own `--d-*` and Tailwind's
`--tw-*` are left out. With Tailwind v4, one `--spacing` unit makes every
space class, so the Space group shows its steps (`p-1` … `p-16`) as
multiples of it.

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
- **Flows:** each job the app is for, step by step, with the step where it goes
  wrong. `gusteau flows` lists what none walks through (`ux.md`).

Things that open on a click are shown open, inline, on a stage that shows what
they sit on. Interactive pieces stay interactive. The user will click them.

## The audit

`gusteau sheet audit` (and `gusteau check`, as `sheet.*` failures) reads:

- **components:** exported PascalCase functions and consts in `.tsx`/`.jsx`,
  `.vue` and `.svelte` files, and SwiftUI views (generic ones too).
  A `private` or `fileprivate` view isn't asked for: no other file can name
  it, so it's shown in its parent's item.
- **pages:** Next `app/**/page.tsx` and `pages/`, SvelteKit `+page.svelte`,
  Astro `src/pages`, and a static site's `.html` files. An app's `index.html`
  entry is `/`.
- **icons:** components in an `icons` file or folder or named `…Icon`, icons
  imported from lucide, heroicons, react-icons, tabler, phosphor or radix, and
  SF Symbols: every name on a line that hands one over (`systemName:`,
  `systemImage:`, `symbol:`, a ternary).

A component counts as shown when the sheet imports it, by its own name, under
another, or as part of a whole module. A component the sheet only names counts
too, unless the sheet declares that name itself. Then the audit says the
sheet's name hides the app's: import the app's under another name
(`import { Sheet as AppSheet }`), or rename the sheet's. A page counts when the sheet
frames its route; `[slug]` takes any segment. An icon counts when the sheet
names it. The sheet's own files and the wiring `sheet init` wrote aren't
pieces of the app. The audit finds the sheet from project.yaml's `sheet:` (a
path or a list), else a `Design.tsx`, `DesignSheet.swift` or `sheet.html` in
the code. Items are `<Item id note>` (React), `data-item` / `data-note`
(HTML) and `…Item(id: "…", note: "…")` (SwiftUI).

A piece that draws nothing of its own is named on a skip line in the sheet,
with why:

```tsx
// gusteau-sheet-skip: Providers, Telemetry — they draw nothing
```

## Keeping it true

- A sheet written before flows: run `gusteau sheet init` again. It adds
  `flows.tsx` and `flows.css`, leaves your sheet alone, and prints the import
  and the section to put in it. `gusteau sheet template` prints a fresh page to
  compare with.
- A UI change and its sheet change go in the same commit.
- A new piece gets an item (and with mycelium,
  `myc add <slug> <file#Symbol> --level <level>`). A piece removed from the app
  is removed from the sheet.
- Never draw a picture of a component on the sheet. If the sheet and the app
  can differ, the sheet is lying.
