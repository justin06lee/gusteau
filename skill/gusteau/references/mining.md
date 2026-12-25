# Reading taste out of everything the user has said

`gusteau mine` gathers every prompt the user wrote to a coding agent on this
machine and hands them to you by project. Your job is to read them and record
the taste in them, so the taste database starts from everything they have
already said instead of from nothing. Do it once when gusteau is first set up
(or when the user asks for it), then `gusteau mine --new` now and then to catch
what was said in sessions that didn't use gusteau.

It is a long read. On a machine with years of sessions, expect hundreds of
prompts. Go project by project, biggest first, and finish each before the next.

## 1. Gather

```sh
gusteau mine                 # every prompt about how things look or work, a file per project, in ~/.gusteau/mine/
gusteau mine --about ux      # only how things work, in ~/.gusteau/mine/ux/ (an earlier read stays as it is)
gusteau mine --new           # only what was said since the last run
gusteau mine --all           # every prompt, when the filtered ones lack context
gusteau mine --me <name,handle>   # what the user is called; remembered for later runs
```

It reads Claude Code (every `~/.claude*` folder), Codex, Grok, OpenCode, Gemini
CLI and ruri. It keeps the user's own words only, with the harness's wrapping
taken off, and names each prompt's project from the folder it was said in.
`index.md` lists the projects with a box to tick as you finish each.
Everything stays on this machine. Never copy these files into a repo.

Agents write prompts too: a note to themselves after a compaction, a message
passed on from another chat. `mine` takes the notes off, and marks a prompt
another agent wrote `(relayed)`: one that opens "(name, for name)", is set out
like a report, or speaks of the user by name. Pass `--me` with the names the
user goes by, so those are caught. A relayed prompt counts only where it
quotes the user.

Each prompt is marked `(ui)`, `(ux)` or both. A database read before 0.9 was read
for looks only: read it again with `--about ux`, and record only how things
work. Its taste in looks is already there, so add the links (`gusteau edit
<id or topic> --serves <topic>`) instead of learning a look twice.

A later `gusteau mine` writes the folder again, ticks and all. Finish the read
before running it again, and use `--new` after that.

## 2. Say what each project is

Before recording anything, set up the list of projects and types. It has to
come first: which type a project is decides where its taste moves up to, and
a project with no type sends everything to global.

```sh
gusteau types                                            # the user's types of thing they make
gusteau type add harness --is "<what it is, in a line>"  # a type of their own, when they name one
gusteau projects add <name> --dir <its folder> --type <type>
```

A type is what the user is making, in their words: a website, an app, a
harness. Their taste differs by it, so ask them for the list if they haven't
given one, and which type each project is when it isn't plain. A product whose
platforms are different types (a website beside a desktop app) gets a type per
platform: `gusteau type set <type> --project <name> --platform <platform>`.
A project gusteau isn't set up in gets a profile in gusteau's home, and its
taste moves in when it is set up. Skip folders that aren't projects (scratch
runs, the home folder, tests). A folder that is one platform of a product
(its website, its desktop app) is that product's platform, not a project of
its own: `gusteau platform add <name> --dir <folder>` in the product, or its
taste counts as a second project agreeing with the first. `gusteau projects`
shows the list; `gusteau projects --prune` tidies it.

## 3. Read a project and record what it shows

Read the project's file from top to bottom. For each thing the user said about
how something looks, feels, moves or reads, decide what it is, the same way as
for a note on the design sheet (`learning.md`):

- **A fix** to one thing ("move it 4px left", "this button is broken") is not
  taste. Skip it. Most prompts are fixes.
- **Taste** generalises beyond the thing it was said about ("no borders,
  separate by tone", "it should fade, never pop"). Record it.
- **A rejection** is something tried and turned down ("nah, take the gradient
  off"). Record it with what they chose instead.
- **How it works** is said as a complaint more often than a wish: "why did it
  scroll", "I had to click three times", "it lost my message", "don't ask me".
  Record what they want to happen, `--side ux --moment <moment>`, and the look
  that carries it, if they gave one, as its own pref with `--serves`. A broken
  thing ("the button does nothing") is a bug, not taste, unless they say how it
  should have been.
- **A reference** ("make it like Linear", "like the sidebar in atlas") says what
  they hold up as right. Record the quality they named, and `--see` where it
  is done right when it is one of their own projects.

```sh
gusteau learn --project <name> --scope project --says "<the taste, in their words>" --quote "<what they wrote>" \
  --at <YYYY-MM-DD> --topic <area.idea> [--why "<their reason>"] [--see <project>:<file>]
gusteau reject --project <name> --tried "<what was tried>" --said "<their words>" --instead "<what they chose>" --at <date>
```

Rules that keep it objective:

- **Only what they said.** Every pref carries a quote and its date. Never
  record what an agent chose, what the code happens to do, or what you would
  guess they like. A prompt written by another agent on their behalf counts
  only where it quotes them.
- **Their words.** `--says` is their phrasing tidied into one sentence, not
  design vocabulary they didn't use.
- **Said again is evidence, not a new pref.** `learn` prints similar prefs.
  When one says the same thing, add to it: `--supports <id> --quote "…" --at
  <date>`. Strength follows the count.
- **The latest word wins.** Read oldest to newest. When they later go the
  other way, the new one `--replaces <id>`; the old one leaves the brief and
  stays in the record.
- **One idea per pref,** with a `--topic` that names the idea, not the project
  (`surface.no-borders`, `motion.fade-not-pop`), so the same taste is found
  across projects.
- **Name the scope.** Pass `--scope project` (or `platform`, with
  `--platform`) on every pref you record here, and a wider one only when the
  quote says so (section 4). Left out, gusteau reads the scope from the words.
- **The same topic for the same idea.** Keep a list of the topics you have
  used and reuse them across projects; that is what lets the same taste be
  found in two of them. When you find you named one idea two ways, `gusteau
  edit <id> --topic <the shared one>`.
- **Specifics stay specific.** A color, a font, a named image belong to the
  project they were said in. "Orange on black" is one project's look, not taste
  for everything.

## 4. Where each pref belongs

Record taste in the project it was said in (`--project <name>`). gusteau moves
it up by itself as the evidence comes in, and says so:

- two or more projects of **one type** agree: it becomes that type's taste;
- projects of **different types** agree: it becomes global;
- two types hold it: global.

Put it higher yourself only when the user said so in the quote:

- "for every website", "in any harness": `--scope type --type <type>`;
- "in general", "always", "never", "every project": `--scope global`.

How they like to be worked with on design (build exactly the sketch, don't add
what wasn't asked for) is global taste too, under a `work.` topic.

## 5. Check the result

```sh
gusteau prefs --scope global         # everywhere
gusteau prefs --scope type --type <type>
gusteau projects                     # every project, its type, how many prefs it holds
gusteau candidates                   # held in two projects, but something holds it back
gusteau map --project <name>         # each behaviour with its look; --gaps for what is missing
gusteau prefs --side unsorted        # what nothing says is about looks or about how it works
gusteau brief --project <name>       # what an agent building there will now read
```

Read the global list and each type's as the user would. Taste that moved up
carries the wording of the project it was said in ("the sidebar in atlas is
glass"): reword it to hold for everything it now covers (`gusteau edit <id>
--says "…"`); its evidence and its projects stay. A pref recorded by mistake
is `gusteau forget <id>`. Anything there that is really one
project's look goes back down (`gusteau demote <id>`). Anything that
contradicts another is a change of mind you missed: `gusteau replace <old>
<new>`. Then tell the user what you found: how many prompts were read, the
taste for everything, the taste per type, and anything you weren't sure of,
for them to correct. Their corrections are taste too: record them.
