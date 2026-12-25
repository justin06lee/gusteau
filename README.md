<div align="center">

<img src="assets/gusteau.svg" alt="gusteau" width="620" />

# gusteau

**A taste layer for AI agents and harnesses.**<br>
*Anyone can cook.*

</div>

---

gusteau keeps your design taste in one place, how things should work (UX) and how they should look (UI), and hands it to whatever agent is building your app. It sets up each new project with its own design sheet, gives the agent a short brief before it starts, and gives it a check to run until the work holds to the sheet. What you approve or correct along the way is recorded, so the next project starts from what you like.

It is a CLI and an MCP server, so it plugs into any harness, coding agent or assistant.

## Install

Needs [bun](https://bun.sh) 1.1 or later.

```sh
bun add -g gusteau
```

Or from a clone, `make` builds a single binary at `dist/gusteau`, copies it to `~/.local/bin`, and installs the agent skill with [bmo](https://github.com/justin06lee/bmo). `make update` rebuilds and replaces both. To run from source, use `bun src/cli.ts <command>`.

## The skill

`skill/gusteau` is an agent skill (a `SKILL.md` any bmo-supported harness can load). It fires whenever an agent builds or changes a front end. The agent reads `gusteau review` and `gusteau brief` first, then builds to the tokens. It keeps a design sheet of every piece in step with the code, runs `check` and `taste`, answers the user's notes on the sheet, and records the taste in those notes. `make` installs it; elsewhere, `bmo add justin06lee/gusteau` (bmo finds the skill in the repo; `bmo update gusteau` follows it).

## Two layers

| Layer | Where | Holds |
| --- | --- | --- |
| Global | `~/.gusteau/` (or `$GUSTEAU_HOME`) | rules, your preferences, reference sheets |
| Type | `~/.gusteau/types/<type>/` | your preferences for one type of thing you make: every website, every app, every harness |
| Project | `./.gusteau/` | tokens, `DESIGN.md`, `DECISIONS.md`, project preferences; the design sheet and its `review.json` live beside the code (`design/` unless `project.yaml` says otherwise) |
| Platform | `<platform folder>/.gusteau/` | for a product on several platforms, each platform's own tokens, sheet, review and preferences |

Global sets the limits and the project picks the values. "Spacing sits on a 4px grid" is global; "spacing is 4, 8, 12, 20, 32" belongs to the project. When they disagree, the task request wins over the project, the project over global, and global over the built-in preset. A `hard` preference can't be overridden by a softer one.

## How it works, and how it looks

```sh
gusteau learn --says "A misclick can be taken back" --side ux --moment undo --topic undo.misclick --scope global
gusteau learn --says "Undo is a bare word in the toast" --serves undo.misclick --scope type
gusteau map
```

```
undo: Removing, leaving, taking back: anything that could be lost.
  p-1a2b3c  A misclick can be taken back
      → Undo is a bare word in the toast (app)  [p-4d5e6f]
```

A preference is about how something works (`ux`), how it looks (`ui`), or how you like to be worked with (`work`). All three are kept the same way: your words, evidence, strength, four levels, promotion.

A behaviour belongs to a **moment** of using the thing: always, start, find, choose, enter, act, respond, wait, empty, fail, undo, read, ask, interrupt, return. `gusteau moments wait` says what a design has to answer there and the UI that usually carries it, for when your own taste says nothing yet. `gusteau moments add <name> --is "…"` makes one of your own.

A look names the behaviour it carries with `--serves` (the behaviour's topic, or a whole moment). That is the map from UX to UI. The behaviour is often the same everywhere while its look differs by type or project, so each sits at its own level: `gusteau map` shows what should happen here and what it happens in here. For a behaviour with no look here, it shows how your other projects carry it. `map --gaps` lists moments with nothing settled, behaviours with no look, and looks whose behaviour nobody kept.

## The loop

```sh
gusteau init "a booking app for a small climbing gym"
gusteau brief
gusteau check
gusteau taste index.html
```

`init` writes `.gusteau/` for the project: tokens (color, type, spacing, radius), a `DESIGN.md` with the goal and principles, and a decision log. The scales have a few steps, each with a job: five spaces (4, 8, 16, 24, 48), three radii and four type sizes. Each project gets its own values. A new project doesn't reuse an earlier one's accent or fonts. Fonts are picked for what the request and your global preferences ask for ("calm", "editorial", "a bakery"), and the reason goes into `DESIGN.md` and a proposed decision you can accept or change. Asking for room ("spacious", "breathing room", a landing page) adds two wider spacing steps (64, 96) and two larger type sizes. "A recipe box called Mise" names the project Mise; otherwise it takes the folder's name.

Each project has a kind: `product` (the default, and what any project that never declared one is), `marketing` or `terminal`. `init` reads it from the request ("a TUI", "a landing page") or takes `--kind`; `gusteau kind terminal` changes it later. The kind decides which rules bend: a terminal app drops the web rules (body size, tap targets, font families, transitions, radius, the 4px grid), and a marketing page may use more color for atmosphere without `taste` calling it loud. A rule or preference can also list its own `kinds:`.

`brief` prints what an agent should read before UI work. How things should work comes first, by moment, each with the look that carries it. Then how they should look, then this project's preferences, decisions, tokens and components, then what was tried and turned down, then the rules' limits in one line. Design basics an agent already knows stay in the primers.

`check` scans the code for values that aren't tokens: colors (hex, `rgb()`/`hsl()`, named colors, Tailwind palette classes), sizes off the scale, and literals that copy a token instead of referencing it. It reads CSS, JS/TS/JSX/TSX, QML, HTML, Vue, Svelte and Swift (paddings, spacings, corners and font sizes). It also reports what the design sheet leaves out: a front end with no sheet, each component, page and icon the sheet doesn't show, and items with no note. In behaviour it finds the browser's own `alert`, `confirm` and `prompt`, click handlers a keyboard can't reach, and, once the sheet has flows, pieces no flow walks through. Failures come out ranked by severity, with a suggested fix, and the command exits 1 until everything passes, so an agent can loop on it. A value chosen on purpose, like a brand logo's colors, is marked with a `gusteau-ignore` comment on its line (`gusteau-ignore-next-line`, `gusteau-ignore-start` … `gusteau-ignore-end` for a block, `gusteau-ignore-file` in the first lines for a whole file); the report counts the lines it skipped. Values in comments and `999px` pill radii aren't failures. It says how many files it read, and says so when a project has no code it can read. It ends by saying where each rule is checked: in code, only in `tokens.json`, on the rendered page by `taste`, or not at all. Passing `check` means the values are tokens, not that the page has taste.

```sh
gusteau check --root ../app --tokens ../app/design/tokens.ts --limit 50
gusteau check --json
```

### Export

```sh
gusteau export --out src/tokens.css
gusteau export --format ts --out src/tokens.ts
```

`export` writes the tokens as CSS custom properties (`--color-accent`, `--space-3`, `--type-lg`, `--radius-md`, …) or as a TS module, so code can refer to tokens instead of copying their values. The file starts with a "generated by gusteau export" line, and `check` skips it. Edit `.gusteau/tokens.json` and export again; don't edit the generated file.

### Taste

```sh
gusteau taste index.html
gusteau taste http://localhost:3000 --width 390
```

`check` only asks whether each value is a token, so a loud page built entirely from tokens passes it. `taste` renders the page in headless Chromium and measures what a value lint can't see: filled buttons and how many sit in the first screen, how often the accent appears, all-caps text, `!`, heavy weights, how much of the page is empty and its widest section break, text contrast against the real background, and line length. It also measures how the page behaves: buttons that don't answer the pointer, things a keyboard can't reach, fields with no name, sideways scrolling, layout that jumps while it loads, labels that wrap. It hovers and never presses anything.

The limits come from your preferences, matched by their words. A preference about quiet or calm limits caps, `!`, heavy text and accent use. One about breathing room or space asks for 60% empty space and one section break at least 3× the body size. One about removing or fewer things allows one filled action and four buttons. Each finding names the preference that asked for it. The rules for one main goal, one accent, contrast and line length apply whatever your preferences say. Like `check`, it exits 1 until the page passes.

It needs a Chromium for playwright-core: `bunx playwright install chromium`, or an installed Google Chrome.

## Platforms

```sh
gusteau init "a notes app called Quill" --platforms web,desktop,mobile
gusteau platform add ios --dir apps/ios
gusteau platform list
gusteau brief --platform desktop
```

A product that ships as a website, a desktop app and a mobile app gets one design per platform, never one merged design. Each platform is a folder with a `.gusteau/` of its own: its own tokens, design sheet and review. By default that's its code's folder (`apps/<name>`, `packages/<name>` or `<name>`) if there is one, else `platforms/<name>`; `--code` names the code's folders when they live elsewhere. Its tokens carry the product's brand (colors, fonts, corners, motion) at the scale its form calls for:

- **desktop:** a pointer and a keyboard, read up close. Body text at 13px on a tighter type ratio, denser space (4, 8, 12, 16, 32) and 28px controls. The rules bend to match: body at least 13px, click targets at least 24px.
- **mobile:** fingers. Tap targets at least 44px, and `taste` renders the page at a phone's 390px width.
- **web:** the product's own scale.

The form comes from the name (`ios`, `android` and `mobile` are mobile; `desktop`, `mac`, `electron` and `tauri` are desktop), or from `--form`. Every command takes `--platform <name>`, or works from inside the platform's folder. At the product itself, `check` and `review` go through each platform in turn, and `brief` lists the platforms.

Taste follows the same split. What the user says on the mobile sheet is mobile's taste. When two platforms agree on something, it becomes the product's taste for every platform, and the command that did it says so. A product's platforms count as one project when deciding what becomes global: three platforms of one product agreeing is still one product's taste.

## The design sheet

```sh
gusteau sheet init        # the stack: next, vite, react-bun, html, or swiftui for an Xcode project
gusteau sheet audit       # every component, page and icon in the code, and which the sheet doesn't show
gusteau sheet serve       # the review endpoint for a sheet with no server (HTML, an iPhone app); --host 0.0.0.0 for a real device
```

Every front end gets a design sheet: one page with everything it is made of, smallest first. It starts with the tokens, read live from the app's stylesheet, then atoms (every icon by name, every button in every state), molecules, organisms (menus and dialogs shown open), templates as proportion diagrams, and every page as a live frame. Each item is the real component with sample data, drawn by the app's real stylesheet, so the sheet can't drift from the app. Each has a note on what it is and why. Under each one, the user picks a verdict ("Looks right", "Change it", "Discuss") and writes notes. They can paste or drop pictures into a note. The notes are kept in `design/review.json`, and the page polls it, so the agent's replies show up.

The sheet is the app's own page. `sheet init` reads the stack and wires it in:

- **Next:** a `/design` route and an `/api/design/*` route handler. Both answer "not found" in a production build.
- **Vite:** a `design.html` page and a dev-server plugin.
- **React on Bun:** a `Design.tsx` and a handler to mount.
- **Static site:** one HTML file, which `sheet serve` serves with the endpoint on 127.0.0.1:4747.
- **SwiftUI:** a debug-only `DesignSheet.swift` screen in the app, sending notes to `sheet serve`.

The review handler is web-standard and uses `node:fs` only, so it runs under Bun, Node, Next and Vite. With no endpoint at all, notes stay in the browser and a **Copy review** button hands them over. The sheet's own frame takes the platform's tokens under names of its own (`--d-*`), so it never collides with the app's. `init` notes where the sheet and its review file are in `.gusteau/project.yaml`.

`sheet audit` is how an app that already exists gets a whole sheet, not a sample. It reads the code and lists everything a sheet must show:

- **Components:** exported React components, Vue and Svelte files, SwiftUI views (a private view counts as part of its parent).
- **Pages:** Next, SvelteKit and Astro routes, and HTML pages.
- **Icons:** the app's own, those from icon libraries (lucide, heroicons, react-icons, tabler, phosphor, radix), and SF Symbols.

Each one comes out with the level it likely sits at, marked shown or not. A piece that draws nothing (a provider, analytics) goes on a `gusteau-sheet-skip:` line in the sheet, with why. The skill runs it until it lists nothing, and `check` fails until then. Every file in the sheet's own folder counts as the sheet, and `check` leaves the sheet's sample values alone.

### Flows: the sheet's UX side

```sh
gusteau flows             # every piece something is done with, and which no flow walks through
```

Pieces alone don't show how an app works, so the sheet ends with **flows**: one item per job ("Renaming a chat"), as a strip of steps from the first thing done to the last. Each step is the real components in the state they are in then, with what the person does and what follows, and the step where it goes wrong. You give a flow a verdict and notes like any other item. `gusteau flows` reads the code for forms, removals and things that load, lists the ones in no flow, and asks what their code doesn't say: what shows when it fails, whether it can be taken back. A piece not worth one goes on a `gusteau-flow-skip:` line, with why. A sheet made before 0.9 gets the helpers by running `sheet init` again.

```sh
gusteau review
gusteau review show atoms-buttons
gusteau review reply atoms-buttons "Ghost buttons now: words alone, a tone on hover." --applied p-1a2b3c
```

`review` lists what changed since the agent last looked: the user's notes after its last reply, and new verdicts. A note that is only thanks is marked `[praise]`, and a stray keystroke `[fragment]`. `reply` answers a thread as Claude. `--applied` names the preferences the change was made for. When the user then marks the item "Looks right" or thanks you for it, those preferences gain evidence on their own.

## Teaching it

```sh
gusteau learn --says "Hover changes value, never hue" --why "a hue shift reads as a different element" --strength hard
gusteau learn --from-project
gusteau reject --tried "Outlined pills" --said "too busy" --instead "ghost buttons"
gusteau candidates
gusteau promote <id>
gusteau demote <id>
gusteau edit <id> --says "Hover changes value only" --topic hover.value
gusteau forget <id>
```

Each preference keeps what it says, why, what to do instead, its scope and its strength, plus its evidence: each time the user showed it (the project, the sheet item, their words, the verdict). Strength follows the evidence. Said once, a preference leans; said twice, or with "hate", "never" or "always", it is strong; four times, it is hard. Recording taste from a note looks like this:

```sh
gusteau learn --says "Fewer steps on every scale" --item tokens-space --quote "way too many sizes, cut it down" --topic scale.few
gusteau learn --supports p-1a2b3c --item tokens-type --quote "way too many sizes, cut it down"
gusteau learn --against p-1a2b3c --quote "actually no"
gusteau learn --says "The mark alone" --replaces p-4d5e6f --quote "nah take the ring of text off"
gusteau prefs
```

`learn` prints the preferences that look like the new one, so evidence goes to the one already kept instead of a copy. The `--topic` (`area.idea`) is how the same taste is recognised across projects. Most notes are fixes to one item ("slightly less padding"), not taste. Telling the two apart is the agent's call, and the skill says how. `--against` records the user going the other way: a project preference with nothing left for it is retired. `--replaces` records a change of mind, and `learn` lists `may conflict` prefs (same topic, or the same subject) when it is left off; `gusteau replace <old> <newer>` retires one after the fact. The old preference is kept but leaves the brief. If the old one is global taste, the new one becomes an exception for this project.

A preference can point at where it is done right (`--see atlas:src/ShareMenu.tsx`), and the brief passes that on, so the next build starts from the real thing.

Taste two or more projects agree on, which no project went against, moves up on its own (to their type, or to global when they are of different types), and the command that caused it says so. `demote <id>` undoes it, and it stays down until you `promote` it. Global taste that two projects go against is demoted the same way. Something said as general ("in general", "every project", "from now on" in your own words, the `--quote`) goes global at once, as does `--scope global`. Taste that moved up keeps up with its projects: what they say afterwards is its evidence too.

`edit` puts a kept preference right without losing its evidence: its wording, `--topic`, `--why`, `--instead`, `--strength`, `--see` (an empty value takes a field away). A reworded preference remembers how it was worded, so the same thing said the old way is still that one. `forget` takes away a preference or a rejection that was recorded by mistake, and what it had replaced comes back. A change of mind is not a mistake: that is `--replaces`, which keeps the history. `gusteau rejections` lists what was turned down, with ids.

A rejection is its own record (`rejections.yaml`, project or `--scope global`): what was tried, what you said, what was chosen instead and when. `--from-project` reads `DECISIONS.md`: an accepted decision becomes a project preference, and a rejected one, like a review item with verdict `reject`, becomes a rejection. It doesn't turn the review's notes into preferences word for word; `gusteau review` hands those to the agent. `candidates` lists taste held in two or more projects that something holds back from global, and `promote` moves one by hand.

## Types: what you are making

```sh
gusteau types                                   # website, app, terminal to start with
gusteau type add harness --is "An agent harness: chat, tool runs, sessions"
gusteau type set harness                        # this project is one
gusteau learn --says "Tool runs fold into one quiet line" --scope type
```

What is right on a marketing site is wrong in a tool you work in all day, so taste is kept per type as well as per project and globally. The types are your own list. `init` reads the type from the request ("a landing page for…") or takes `--type`, and a product's platforms can each be a different type. The brief gives an agent your global taste, then **For every <type>**, then the project's.

Taste moves up by evidence. Two projects of one type agreeing makes it that type's taste, not everyone's: two harnesses with glass menus says how your harnesses look. The same taste in projects of different types, or held by two types, is global.

## Another project's taste, by name

```sh
gusteau projects                    # every project gusteau keeps taste for
gusteau like atlas                  # everything about how atlas looks
gusteau like atlas:desktop --only tokens,prefs
gusteau like atlas --only ux        # how atlas works, each behaviour with its look
gusteau like atlas --keep           # this project draws on atlas: it rides in every brief here
gusteau init "a reader for long articles" --like atlas
```

"Make it like atlas" is a request an agent can now answer. `like` prints that project's tokens and fonts, everything you said of it, what you turned down there, and where its code and design sheet are, so the agent reads the real components instead of guessing. `--keep` records it in `project.yaml`, and `init --like` starts a new project from that one's colors, fonts, corners and motion. Any command takes `--project <name>` to work on a project from anywhere.

## Mining: start from everything you have already said

```sh
gusteau mine              # every prompt you wrote to a coding agent, by project, in ~/.gusteau/mine/
gusteau mine --new        # only what was said since the last run
gusteau mine --about ux   # only how things work, in a folder of its own
gusteau mine --me Sam     # your name: a prompt that speaks of you by name was written by another agent
```

Coding agents keep a transcript of every session on your machine. `mine` reads your own prompts out of them (never the agent's replies or tool output), takes off what the harness wrapped around them, names the project each was said in, and keeps the ones about how things look or work (marked `(ui)`, `(ux)` or both) with the short replies around them, where corrections live. An agent's notes to itself (a handoff after a compaction) are left out, and a prompt another agent wrote on your behalf is marked `(relayed)`, so it counts only where it quotes you. It reads Claude Code (every `~/.claude*` folder), Codex, Grok, OpenCode, Gemini CLI and ruri. Nothing leaves the machine.

The skill then has the agent read each project's file and record what it shows, one pref per idea, each with your quote and the day you said it (`learn --project <name> --quote "…" --at 2026-03-02`). Taste for a project gusteau isn't set up in yet is kept in gusteau's home and moves into the project when it is. A taste database built this way starts with what you have said for years, weighed the same way as what you say tomorrow.

## References

When a request asks for another company's look ("make it feel like Linear"), the agent asks for that sheet by name:

```sh
gusteau ref linear
gusteau ref template
gusteau ref save linear linear.md
```

If there is no sheet yet, it prints `not found`. The agent researches that design, fills in the template and saves it. Next time it's there.

## Components and mycelium

gusteau's own component library is retired (0.4.0). [mycelium](https://github.com/justin06lee/mycelium) (`myc`) keeps a project's components: their code, and the version the user approved. gusteau keeps the taste, the tokens, the design sheet and its review. When `myc` is on the PATH and the project has a `.mycelium/`:

- A sheet item's id is the component's mycelium slug.
- `review` adds what changed since the user approved it, with the files that changed. Keeping the new version is an approval, so it confirms the preferences the change was made for. Keeping the old one is `myc restore <slug>`.
- `brief` names the ones that changed.

The design sheet is always the app's own page. In 0.4, `myc play` stood in for it, and it showed only what was registered.

## Primers

```sh
gusteau primer ux
```

Six short reminders: design elements, design principles, typography, color, layout and grids, UX. The brief leaves them out; the full text is one command away.

## With an agent

Drop the instructions into the project's `AGENTS.md` or `CLAUDE.md`:

```sh
gusteau agents >> AGENTS.md
```

Or run it as an MCP server over stdio:

```json
{ "mcpServers": { "gusteau": { "command": "gusteau", "args": ["mcp"] } } }
```

The MCP tools are `brief`, `check`, `taste`, `export`, `init`, `types`, `type_set`, `projects`, `map`, `moments`, `flows`, `like`, `mine`, `platform_add`, `platform_list`, `sheet_init`, `sheet_audit`, `review`, `review_show`, `review_reply`, `learn`, `replace`, `edit`, `forget`, `reject`, `prefs`, `promote`, `demote`, `ref_lookup`, `ref_template`, `ref_save` and `primer`. Tools that work in a project also take `platform`. The skill uses the CLI. Registering the server for every project (`claude mcp add -s user gusteau -- gusteau mcp`) is optional, and puts its tools in every session.

## Absence over prohibition

gusteau steers by what it leaves out, not by what it forbids. The brief never names other projects unless you asked for one by name (`like`), never lists the saved references, and never says "don't". The one record of a "no" is this project's and your global rejections, written as what happened (tried, said, went with) rather than as a rule. A reference sheet comes back only when it is asked for by name. Each project's values are kept apart from earlier ones by the code that generates them, not by an instruction to the agent. An agent can't copy what it was never shown.

See [SPEC.md](SPEC.md) for the record formats and the details.
