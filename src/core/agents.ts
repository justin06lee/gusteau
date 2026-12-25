/** The snippet a harness drops into AGENTS.md / CLAUDE.md so its agent uses gusteau. */
export const AGENTS_SNIPPET = `## Design

This project keeps its design sheet in \`.gusteau/\`. Before UI work, read \`gusteau brief\`.
Every piece of UI is an item on the design sheet, the app's own page (\`gusteau sheet init\` makes one): the
real component with sample data, a note, a verdict and a thread. \`gusteau sheet audit\` lists every component,
page and icon the sheet doesn't show yet; it is done when that lists nothing. When the UI changes, the sheet
changes in the same commit. Its flows show how the app works, a job at a time (\`gusteau flows\` lists what
none walks through). \`gusteau map\` has how things should work here and the look that carries each;
\`gusteau moments <name>\` has what to answer where nothing is settled.
While building, \`gusteau check\` lists what's off: fix the top item and run it again until it passes.
Then \`gusteau taste <page>\` renders the page and measures it against the user's preferences; fix what it lists the same way.
\`gusteau review\` lists the user's new notes and verdicts on the sheet: act on them, answer each with
\`gusteau review reply <item> "..." --applied <pref ids>\`, and record the taste in them in the user's words with
\`gusteau learn --says "..." --item <item> --quote "<their words>" --topic <topic>\`
(how it works: \`--side ux --moment <moment>\`; a look that carries a behaviour: \`--serves <its topic>\`);
when they turn something down, \`gusteau reject --tried "..." --said "..." --instead "..."\`.
When a request names another company's or product's look, \`gusteau ref <name>\` returns its saved sheet;
if there is none, research that design and save one with \`gusteau ref save <name> <file>\`
(\`gusteau ref template\` prints the outline).
With mycelium (\`myc\`), \`myc search <words>\` finds a component already built, a new one is registered with
\`myc add <slug> <file#Symbol> --level <level>\`, and its slug is its id on the sheet.
`;
