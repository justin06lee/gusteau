# Turning notes into taste

gusteau keeps the evidence, weighs it and moves taste between a project and
the user's global taste. It has no judgement of its own, so the judgement is
yours: you are already reading the note to answer it. Do it as you answer,
one note at a time, not in a batch afterwards.

## What a note is

| The note | What it is | What you do |
| --- | --- | --- |
| "a bit less padding up top", "actually go back to 15", "icon a hair smaller" | A fix to this item's values | Make the change and reply. No `learn`: a value here isn't taste everywhere. |
| "not into these buttons, ghost ones feel better" | Taste, said once | `learn --says "Ghost buttons: words alone, a tone on hover" --quote "…" --item atoms-buttons --topic buttons.ghost` |
| "way too many sizes, cut it down", on space, then type, then shape | The same taste on several items | `learn` it once, then add the later notes with `--supports <id>`. Evidence on several items makes it strong, and on four makes it hard. |
| "hate this. every input needs a placeholder" | Taste, said strongly | `learn` it; strong words ("hate", "never", "always") make it strong at once |
| "arrow's off again here", on a third popover | More evidence for a kept pref | `--supports <id>` with the quote and this item |
| "it flashes see-through, then pops in at the end" | A bug | Fix it. If it reveals taste ("things animate as one, never snap"), record that taste. |
| "nah take the ring of text off", after you tried it | Something tried and turned down | `gusteau reject --tried "A ring of text around the logo" --said "K i don't like it" --instead "The mark alone"` |
| "undo that, undo", "my idea made it worse" | A change of mind about an attempt | Revert. If a pref led to that attempt, `--against <id>`. |
| "make it 14" then later "15 actually" | A refinement | A value, not taste. If it was recorded as a pref, `--says "…" --replaces <id>`. Whenever the user reverses a kept pref, `--replaces` is how the old one leaves the brief; `gusteau replace <old> <new>` fixes one `learn` left behind. |
| "ooh nice!!!!", "love this banner", "looks great" | Praise (`[praise]`) | Nothing to record. It confirms the prefs you `--applied` on your last reply, and gusteau records that itself. |
| "l", "wai", half a sentence | A fragment (`[fragment]`), or a sentence finished in the next note | Read it together with the next note, or skip it. |
| "looks great! maybe a touch taller though" | Praise with a fix | Do the fix. The praise still confirms what you applied. |
| "build what i drew", "in general …", "every project" | Taste for everything | `--scope global` |
| "on any website", "harnesses should never …" | Taste for a type of thing | `--scope type` |
| "why do I have to press save", "don't ask me, just do it", "I lost what I typed" | How it works | Fix it, and `learn --side ux --moment <moment> --topic <topic>`: a complaint about what happened is nearly always taste |
| "when it fails just put a small line under it" | A behaviour and its look | Two `learn`s: the behaviour (`--side ux --moment fail --topic fail.inline`), then the look (`--serves fail.inline`) |
| Questions ("is that broken or is it just the sample?") | A question | Answer it in the thread |

## Writing it down

- **`--says`** is the taste in the user's own words, as one plain sentence:
  what they like, not what they forbid. Write "Ghost buttons: words alone, a
  tone on hover", not "No filled buttons". Keep their vocabulary ("tinted
  liquid glass", "washed-out text").
- **`--why`** is only their reason, when they gave one. Don't invent one.
- **`--quote`** is what they actually wrote, trimmed to the part that carries
  the taste.
- **`--item`** is the sheet item's id. It is how an approval of that item later
  confirms the pref.
- **`--topic`** is `area.idea`, lower case, from a small shared vocabulary.
  Reuse a topic `learn` showed you before making a new one. Examples:
  `scale.few`, `buttons.ghost`, `buttons.icon-bare`, `motion.no-snap`,
  `popover.seamless-arrow`, `inputs.placeholder`, `copy.no-unrequested`,
  `feedback.every-action`, `surfaces.tonal`, `nav.barely-there`,
  `layout.empty-space-ok`. Topics are how the same taste is recognised across
  projects, so name the idea, not the project.
- **`--side`** is `ux` (how it works), `ui` (how it looks) or `work` (how to
  work with them). Pass it for `ux`, with `--moment`. A topic that starts with
  a moment (`undo.misclick`, `wait.skeleton`) or with `work.` says it by
  itself.
- **`--serves`**, on a look, names the behaviour it carries: that pref's topic,
  or a moment. It is how the next project knows not only what should happen but
  how it shows. When `learn` says "no look carries it yet", listen for the look
  in the user's next notes. `ux.md` has the whole of it.
- **One pref per idea.** A note with three ideas is three `learn`s. A note that
  restates a kept pref is `--supports`.

## Project, type and global

Taste is recorded in the project by default. gusteau moves it:

- Taste that two or more projects agree on (same topic, or the same words) and
  that no project went against moves up by itself: to their **type** when the
  projects are all one type (two harnesses agreeing says how harnesses look),
  to **global** when they are of different types. Taste two types hold is
  global. Tell the user, and tell them `gusteau demote <id>` undoes it.
- Type or global taste that two projects go against is demoted by itself. A
  single project going against it is an exception for that project only
  (`--replaces` records it that way).
- What the user says as general goes up at once: `--scope global` ("in
  general", "every project", "from now on"; gusteau spots those in the quote),
  or `--scope type` ("every website", "any harness"; `--type <type>` names a
  type other than this project's).
- Taste that moved up keeps up: what its projects say afterwards is added to
  it. When it reads as one project's wording, give it a general one with
  `gusteau edit <id> --says "…"`; the projects still count as holding it.
- `gusteau prefs` lists what is kept, with strength and evidence counts
  (`--scope type --type <type>` for one type). `gusteau candidates` lists
  taste held in two or more projects that something is holding back.
  `gusteau promote <id>` makes one global by hand.
- `gusteau edit <topic> --side ux --moment <moment>` sorts a topic everywhere it
  is kept; `gusteau prefs --side unsorted` lists what nothing sorts yet.
- `gusteau edit <id>` puts a pref right (wording, `--topic`, `--why`, `--see`)
  and keeps its evidence. `gusteau forget <id>` takes away one recorded by
  mistake (a rejection too: `gusteau rejections` lists them). Neither is for
  a change of mind: that is `--replaces`.
- A project with no type only ever sends taste to global, which is how one
  project's look ends up everywhere. Set the type first (`gusteau type set`).
