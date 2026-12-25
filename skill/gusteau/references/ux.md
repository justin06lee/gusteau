# How it works: behaviour, the look that carries it, and flows

A design is two things: what happens, and how that looks. gusteau keeps both
the same way (the user's words, evidence, four levels, promotion), and keeps
the link between them, so one behaviour can look one way in a terminal and
another on a website and still be the same behaviour.

## The three sides

| Side | What it is | An example |
| --- | --- | --- |
| `ux` | how it works: what happens, when, what it asks, what it remembers, where a thing is found | "A misclick can be taken back" |
| `ui` | how it looks: material, color, type, shape, density, motion | "Undo sits in the toast, bare" |
| `work` | how the user likes to be worked with | "Build exactly the sketch" |

The test: would it still hold if the app had no pictures at all, only words
read aloud? Then it is `ux`. "The list stays where I left it" is `ux`. "The
list fades at its edges" is `ui`. A sentence with both ("when I delete it, it
should shrink away and let me undo") is two prefs, joined.

## Moments

A behaviour belongs to a moment of using the thing. `gusteau moments` lists
them (always, start, find, choose, enter, act, respond, wait, empty, fail,
undo, read, ask, interrupt, return). `gusteau moments wait` says what a design
has to answer there, and the UI that usually carries it. The user can have
their own: `gusteau moments add <name> --is "<what it is>"`.

## The map

```sh
gusteau learn --says "Saving never moves me" --side ux --moment respond --topic respond.save --quote "…"
gusteau learn --says "The button turns into a check, then back" --serves respond.save --scope type --quote "…"
gusteau map                  # each behaviour here, and the look that carries it
gusteau map wait             # one moment
gusteau map --gaps           # moments with nothing settled, behaviours with no look, looks with no behaviour
```

- `--serves` goes on the look. It names the behaviour's topic (an id works
  too, and is kept as its topic), or a moment, for a look that holds for the
  whole of it ("anything loading is a skeleton": `--serves wait`).
- The behaviour is usually wider than its look. "Everything can be undone" is
  often global; how undo shows is the type's or the project's. Record each at
  its own level.
- Link only what the user joined, or what is plainly the look of that
  behaviour. A look that carries nothing (a colour, a corner) has no
  `--serves`.

## Building from it

For each thing the change lets someone do:

1. Name the moments it goes through. A form is enter, respond, wait and fail;
   a list is start, find, wait, empty and fail.
2. For each, read the brief's **How it works**. A behaviour with "shows as"
   under it is settled: build that.
3. A behaviour with no look: keep the behaviour, and draw it with pieces the
   app already has. `gusteau map` shows how the user's other projects carry it
   ("none kept here; atlas: …"): a lead, not a rule for this one. When the user approves it, record the look with
   `--serves`.
4. A moment with nothing settled: answer its questions
   (`gusteau moments <name>`) with the usual UI. Say in your reply which ones
   you answered yourself.

## Flows, on the design sheet

A sheet of pieces can't show how the app works. Its **Flows** section does:
one item per job, as a strip of steps from the first thing done to the last,
each step the real pieces in the state they are in then. It takes a verdict
and notes like any item, and what the user says there is about how it works.

```tsx
<Flow id="flow-rename" title="Renaming a chat" moments="act respond fail"
      note="In place, and saves itself: naming a chat isn't worth a dialog." live={<ChatRow chat={sample} />}>
  <Step does="Click the name" then="It becomes a field, the name selected"><ChatRow chat={sample} editing /></Step>
  <Step does="Press Enter" then="The new name is there at once"><ChatRow chat={renamed} /></Step>
  <Step goes="If it couldn't save" does="Nothing" then="What was typed stays, and the row says why"><ChatRow chat={renamed} error="Offline" /></Step>
</Flow>
```

- `does` is what the person does, `then` what follows. `goes` marks a step off
  the main path. `live` is the real thing on sample data, to try.
- `moments` names the moments it goes through. A flow that waits, or that can
  fail, shows that step too.
- `pieces="ChatRow Toast"` names what a step draws through another component.
- **HTML:** an item with `data-flow="<moments>"` holding
  `<li data-does data-then data-goes>`. **SwiftUI:** `SheetFlow` and `SheetStep`.

`gusteau flows` reads the code for every piece something is done with: a form,
a removal, something that loads. It lists the ones no flow walks through, and
what their code doesn't say (what shows when it fails, whether it can be taken
back). Those questions are the point: settle each one in the app, then show it
in the flow. A piece not worth a flow goes on a line of its own, with why:

```tsx
// gusteau-flow-skip: SearchField — it only filters what is in view
```

Once a sheet has one flow, `gusteau check` fails for the pieces still missing
(`flow.missing`) and for a flow with fewer than two steps (`flow.steps`).

**A sheet from before 0.9** gets the helpers from `gusteau sheet init` (it
leaves the sheet itself alone and prints the import and the section to add).

## Checked

- In code (`gusteau check`): `ux.native-dialog`, the browser's own `alert`,
  `confirm` or `prompt`; `ux.keyboard`, a `<div>` or `<span>` that acts on a
  click and can't be reached by keyboard. Put the handler on a real button
  rather than adding a role.
- On the page (`gusteau taste`): buttons that don't answer the pointer, things
  a keyboard can't reach, fields with no name, sideways scrolling, layout that
  jumps while it loads, labels that wrap. Those the user asked for are held to
  their words. `taste` hovers and never presses anything.
- By you: do each flow once in the running app, with the keyboard, on a slow
  connection, and with the thing it needs failing.
