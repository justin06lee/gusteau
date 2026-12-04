# Building the design sheet

The sheet is one page with everything a front end is made of, smallest first.
It is where the user reviews the design, so it has to be the truth: real
components, the real stylesheet, and token values read as they stand.

## Where it lives

- **The project has mycelium** (`myc` and a `.mycelium/`): the sheet is
  `myc play`, the components mycelium keeps, each live. gusteau only notes it.
  The rest of this file is for projects without mycelium.

- **The app has a server, or a dev server with routes:** a route at `/design`
  in the app, plus the review endpoint mounted in its server. That's
  `gusteau sheet init --stack react-bun --dir <where pages live>`.
- **A static site, or no server:** one HTML file
  (`gusteau sheet init --stack html`) that links the app's stylesheet.
  `gusteau sheet serve` serves the project folder and the review endpoint on
  127.0.0.1:4747. Without any endpoint (a static deploy), notes stay in the
  browser and **Copy review** turns them into markdown to paste into a chat.
- **Another stack** (Vue, Svelte, Astro, a native toolkit): start from the HTML
  template's structure and port the review box. The endpoint is three routes
  (`src/core/review-handler.ts` in gusteau, also written to the project by
  `sheet init --stack react-bun`): GET and POST `/api/design/review`, and GET
  `/api/design/shot`.
- **A product on several platforms:** one sheet per platform
  (`gusteau sheet init --platform <name>`), in that platform's folder. A
  desktop app built on web tech (Electron, Tauri) uses the React or HTML sheet
  inside its own window. A native mobile app gets a sheet screen in the app
  itself (a debug-only route), showing the real components. Its review box
  posts to `gusteau sheet serve --platform <name>` on the development machine.
  Pages are framed at the platform's size: 390 wide for a phone.

The review file is `design/review.json` unless `.gusteau/project.yaml` says
otherwise (`review: path`). Its format:

```json
{ "items": { "<id>": { "verdict": "approve" | "change" | "discuss" | null,
  "thread": [{ "author": "you" | "claude", "text": "…", "at": "<ISO>", "images": ["shots/<file>"] }] } } }
```

Pictures pasted into notes are saved under `shots/` beside the file. Read them
when a note refers to one.

## Worked example: React + Bun

1. `gusteau sheet init --stack react-bun --dir web/design` writes
   `Design.tsx`, `sheet.css`, `review-handler.ts`, `tokens.css` and
   `design/review.json`.
2. Mount the endpoint first in the server's fetch:
   `const r = await handleReview(req, "design/review.json"); if (r) return r;`
3. Route `/design` to `<Design />`, and make sure the app's stylesheet (with
   the token custom properties) is loaded on that route.
4. Fill each `<Level>` with `<Item id="<slug>" title="…" note="…">` wrapping
   the real component, imported from where the app imports it, with sample
   data. Use `wide` for anything that needs the full row.
5. Pages: `<iframe src="/the/route">` inside `.d-page`, which shows it at half
   size.

## What goes on it

- **Tokens:** generated from the `:root` custom properties: color, space,
  type, shape, motion. Write a one-line note on each saying what each step is
  for ("4 within a thing, 8 between related things, 16 inside a card, 24 the
  gutter, 48 between regions").
- **Atoms:** icons (all of them, by name), buttons in every variant and state,
  fields, dropdowns, swatches, anything single.
- **Molecules:** the atoms combined: a card, a row, a labelled value, a
  composer.
- **Organisms:** sections: a list, a panel, a dialog, a header.
- **Templates:** each page's skeleton with its proportions (columns as
  fractions, the widths they keep).
- **Pages:** the real pages, live.

Things that open on a click (popovers, menus, dialogs) are shown open, inline,
on a stage that shows what they sit on. Interactive pieces stay interactive.
The user will click them.

## Keeping it true

- A UI change and its sheet change go in the same commit.
- New piece: with mycelium, `myc add <slug> <file#Symbol> --level <level>`
  (`gusteau check` reports what isn't on the sheet yet). Without it, add an
  item to the sheet.
- A piece removed from the app is removed from the sheet (`myc remove <slug>`).
- Never draw a picture of a component on the sheet. If the sheet and the app
  can differ, the sheet is lying.
