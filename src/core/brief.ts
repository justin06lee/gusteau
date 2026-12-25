import { join, relative } from "node:path";
import { audit, coverageLine } from "./audit";
import { mycSheet } from "./myc";
import { FORM_NOTES, KIND_NOTES, loadForm, loadKind, rulesFor, type Kind } from "./kind";
import { loadProject, platformOf, platformRoots, productRoot } from "./project";
import { byStrength, drawnFrom } from "./like";
import { loadTypes, typeOf } from "./types";
import { parseDecisions, effectivePrefs, type Pref } from "./prefs";
import { effectiveRejections, type Rejection } from "./rejections";
import { DEFAULT_RULES, loadRules, type Rule } from "./rules";
import { loadReview } from "./review";
import { projectDir, readText } from "./store";
import { loadTokens, type Tokens } from "./tokens";
import { flows, flowsLine } from "./flows";
import { isSide, uxGaps, uxMap, type MomentTaste } from "./ux";

/** One markdown section of a design doc, by heading. */
export function section(md: string, heading: string): string {
  const m = md.match(new RegExp(`^##\\s+${heading}\\s*\\n([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, "mi"));
  return m ? m[1]!.trim() : "";
}

export function summarizeTokens(t: Tokens): string {
  return [
    `fonts ${t.font.heading} / ${t.font.body} / ${t.font.mono}`,
    `accent ${t.color.accent} on ${t.color.bg}`,
    `type ${t.type.scale.join(" ")} (ratio ${t.type.ratio})`,
    `space ${t.space.join(" ")}`,
    `radius ${t.radius.sm} ${t.radius.md} ${t.radius.lg}`,
    `motion ${t.motion.fast} ${t.motion.base} ${t.motion.slow}ms`,
  ].join("; ");
}

const prefLine = (p: Pref) => `- ${p.says}${p.why ? ` (${p.why})` : ""}${p.strength === "hard" ? " [hard]" : ""}${p.see?.length ? `; see ${p.see.join(", ")}` : ""}`;
/**
 * A list of prefs as lines. Once there are too many to hold in mind as one list, they are set out by what they
 * are about (the first part of each topic: motion, layout, work…), strongest area first; an area with a single
 * pref, and prefs with no topic, go together at the end.
 */
export function tasteLines(prefs: Pref[]): string[] {
  if (prefs.length < 12) return prefs.map(prefLine);
  const areas = new Map<string, Pref[]>();
  for (const p of prefs) { const a = p.topic?.split(".")[0] ?? ""; areas.set(a, [...(areas.get(a) ?? []), p]); }
  const named = [...areas].filter(([a, ps]) => a && ps.length > 1);
  const rest = [...areas].filter(([a, ps]) => !a || ps.length < 2).flatMap(([, ps]) => ps);
  return [...named.flatMap(([a, ps]) => [`### ${a}`, ...ps.map(prefLine)]), ...(rest.length ? [...(named.length ? ["### and"] : []), ...rest.map(prefLine)] : [])];
}

/** Where a pref that isn't the user's everywhere holds: the type's name, this project, this platform. */
const heldAt = (p: Pref) => (p.scope === "global" ? "" : p.scope === "type" ? ` (every ${p.type})` : ` (this ${p.scope})`);

/**
 * How it works: what the user wants to happen, by the moment it happens in, strongest first; under each, how that
 * shows here. Every level together: what an agent looks up is a moment ("what happens when this fails?"), not a level.
 */
export function uxLines(map: MomentTaste[]): string[] {
  const out: string[] = [], shown = new Set<string>();
  // a look that carries two behaviours is written out once
  const look = (p: Pref) => { const again = shown.has(p.id); shown.add(p.id); return `shows as: ${again ? `${p.says.split(/[:;,.]/)[0]} (above)` : prefLine(p).slice(2) + heldAt(p)}`; };
  for (const m of map) {
    if (!m.rows.length && !m.ui.length) continue;
    out.push(`### ${m.moment.name}: ${m.moment.is}`);
    for (const r of [...m.rows].sort((a, b) => byStrength(a.ux, b.ux))) out.push(prefLine(r.ux) + heldAt(r.ux), ...r.ui.map((p) => `  - ${look(p)}`));
    for (const p of m.ui) out.push(`- ${look(p)}`);
  }
  if (!out.length) return out;
  const open = uxGaps(map).moments.map((m) => m.name);
  if (open.length) out.push(`Nothing settled for: ${open.join(", ")}. \`gusteau moments <name>\` has what a design must answer there, and the UI that usually carries it.`);
  return out;
}

const rejectionLine = (r: Rejection) =>
  `- ${r.tried}${r.said ? `: "${r.said}"` : ""}${r.instead ? `. Went with: ${r.instead}` : ""}${r.when ? ` (${r.when})` : ""}`;

/** The default rules' limits in one line; the rest of the default rules are design basics an agent already knows. */
const LIMITS: Record<string, (r: Rule) => string> = {
  "spacing.grid": (r) => `${r.step}px grid`,
  "type.families": (r) => `${r.max} font families at most`,
  "type.body": (r) => `body ≥${r.min}px`,
  "type.leading": (r) => `line height ${r.min}–${r.max}`,
  "type.measure": (r) => `lines ${r.min}–${r.max} characters`,
  "color.contrast": (r) => `contrast ≥${r.min}:1`,
  "color.accent": (r) => (r.max === 1 ? "one accent" : `${r.max} accents at most`),
  "motion.duration": (r) => `transitions ${r.min}–${r.max}ms`,
  "touch.target": (r) => `tap targets ≥${r.min}px`,
};
const BASICS = new Set(DEFAULT_RULES.map((r) => r.id));

function summarize(t: Tokens, kind: Kind): string {
  if (kind !== "terminal") return summarizeTokens(t);
  return `accent ${t.color.accent} on ${t.color.bg}; text ${t.color.text}, muted ${t.color.muted}`;
}

/**
 * The compact context an agent reads at task time: the user's taste first, then this project, then limits.
 * Nothing about other projects. On a platform (a product's website, desktop or mobile app) it is that
 * platform's brief: the product's taste and decisions, then the platform's own prefs, tokens and components.
 * At a product with platforms and no tokens of its own, it says which platforms there are.
 */
export function compileBrief(root = process.cwd(), opts: { like?: string[] } = {}): string {
  const product = productRoot(root);
  const dir = projectDir(product);
  const design = readText(join(dir, "DESIGN.md")) ?? "";
  const tokens = loadTokens(root);
  const kind = loadKind(root);
  const platform = platformOf(root);
  const platforms = platformRoots(root);
  const { global, type: ofType, project, platform: own } = effectivePrefs(root, kind);
  for (const list of [global, ofType, project, own]) list.sort(byStrength);
  const map = uxMap([...own, ...project, ...ofType, ...global]);
  // a look written with the behaviour it carries isn't listed again with the looks
  const carried = new Set(map.flatMap((m) => [...m.rows.flatMap((r) => r.ui), ...m.ui]).map((p) => p.id));
  const looks = (ps: Pref[]) => ps.filter((p) => !carried.has(p.id) && isSide("ui")(p));
  const withThem = [...global, ...ofType, ...project, ...own].filter((p) => !carried.has(p.id) && isSide("work")(p));
  const type = typeOf(root);
  const typeDef = type ? loadTypes().find((t) => t.name === type) : undefined;
  // other projects this one draws on, by name: kept in project.yaml, or asked for this once
  const likes = [...new Set([...(loadProject(product).like ?? []), ...(loadProject(root).like ?? []), ...(opts.like ?? [])])];
  const rejections = effectiveRejections(root, kind);
  const decisions = parseDecisions(readText(join(dir, "DECISIONS.md")) ?? "").filter((d) => /accept/i.test(d.status));
  // what the front end is made of and how much of it the sheet shows; with mycelium, what changed since approved
  const myc = mycSheet(root);
  const changed = (myc?.items ?? []).filter((c) => c.changed);
  const sheetAudit = audit(root);
  const form = loadForm(root);
  const rules = rulesFor(loadRules(), kind, form);
  const waiting = Object.values(loadReview(root).items).filter((i) => {
    const t = i.thread ?? [];
    return t.length && t[t.length - 1]!.author === "you";
  }).length;
  const sheet = sheetAudit.listed.map((f) => relative(root, f)).join(", ");
  const out: string[] = ["# Design brief"];
  const add = (title: string, lines: string[]) => lines.length && out.push("", `## ${title}`, ...lines);

  const goal = section(design, "Goal");
  const others = platforms.filter((p) => p.name !== platform);
  add("Goal", [
    ...(goal ? [goal] : []),
    ...(type ? [`Type: ${type}.${typeDef ? ` ${typeDef.is}` : ""}`] : []),
    `Kind: ${kind}. ${KIND_NOTES[kind]}`,
    ...(platform && form ? [`Platform: ${platform}. ${FORM_NOTES[form]}${others.length ? ` The product also ships as ${others.map((p) => p.name).join(", ")}; each platform has its own tokens and design sheet.` : ""}`] : []),
  ]);
  add("How it works", uxLines(map));
  add("How it looks", tasteLines(looks(global)));
  if (type) add(`For every ${type}`, tasteLines(looks(ofType)));
  const flowsHere = flows(root, sheetAudit);
  const here = [
    ...(tokens ? [`- Tokens in ${platform ? "this platform's " : ""}.gusteau/tokens.json: ${summarize(tokens, kind)}. Every ${kind === "terminal" ? "color" : "size, color and duration"} comes from there.`] : []),
    ...(sheetAudit.pieces.length && sheet ? [`- The design sheet (${sheet}) shows ${coverageLine(sheetAudit)}.${sheetAudit.missing.length ? " `gusteau sheet audit` lists the rest; put each on it." : ""}`] : []),
    ...(flowsHere.acts.length ? [`- ${flowsLine(flowsHere)}`] : []),
    ...(changed.length ? [`- Changed since the user approved them: ${changed.map((c) => c.name).join(", ")}. \`gusteau review\` has what changed.`] : []),
  ];
  const shared = [...tasteLines(looks(project)), ...decisions.map((d) => `- ${d.title}${d.why ? ` (${d.why})` : ""}`)];
  if (platform) {
    add("This product, on every platform", shared);
    add(`This platform: ${platform}`, [...tasteLines(looks(own)), ...here]);
  } else add("This project", [...shared, ...here]);
  if (!platform && platforms.length)
    add("Platforms", [
      ...platforms.map((p) => `- ${p.name} (${p.form}): ${relative(root, p.root) || "."}`),
      "- Each has its own tokens, design sheet and review. Work on one with `--platform <name>` (or from its folder): `gusteau brief --platform <name>`.",
    ]);
  add("Working with them", withThem.sort(byStrength).map((p) => prefLine(p) + heldAt(p)));
  for (const ref of likes) add(`Drawn from ${ref}`, drawnFrom(ref));
  add("Tried and turned down", rejections.map(rejectionLine));
  const limits = rules.flatMap((r) => (LIMITS[r.id] && (r.min ?? r.max ?? r.step) != null ? [LIMITS[r.id]!(r)] : []));
  add("Limits", [
    ...(limits.length ? [limits.join(" · ")] : []),
    ...rules.filter((r) => !BASICS.has(r.id)).map((r) => `- ${r.says}`),
  ]);
  add("Tools", [
    "- `gusteau check` lists what's off; fix the top item and run it again until it passes. A value chosen on purpose (a brand logo's colors, an OG image's sizes) gets a `gusteau-ignore` comment on its line, or `gusteau-ignore-start` / `-end` around a block.",
    ...(waiting ? [`- ${waiting} item${waiting === 1 ? "" : "s"} on the design sheet ha${waiting === 1 ? "s" : "ve"} notes waiting: \`gusteau review\`.`] : []),
    !platform && platforms.length
      ? "- Each platform has its own design sheet (`gusteau sheet init --platform <name>`): the real components, a verdict and a thread per item. Change a platform's sheet with its code; never merge the platforms into one sheet."
      : sheet
        ? `- Every piece of UI is an item on the design sheet (${sheet}): the real component with sample data, a note, its verdict and its thread. Change the sheet with the code; \`gusteau sheet audit\` says what it doesn't show yet.`
        : sheetAudit.pieces.length
          ? `- This front end has no design sheet yet: \`gusteau sheet init\`, then put every piece on it (\`gusteau sheet audit\` lists ${sheetAudit.pieces.length}).`
          : "- Every piece of UI goes on the design sheet (`gusteau sheet init` makes one): the real component, a note, its verdict and its thread. Change the sheet with the code.",
    "- `gusteau review` lists the user's new notes and verdicts. Act on them, answer each with `gusteau review reply <item> \"...\" --applied <pref ids>`, and record the taste in them in their words: `gusteau learn --says \"...\" --item <item> --quote \"...\" --topic <topic>`. When they change their mind about a pref listed here, add `--replaces <id>` (`gusteau prefs` has the ids), or the old one stays in this brief. When they turn something down, `gusteau reject --tried \"...\" --said \"...\" --instead \"...\"`.",
    "- When the request names another company's or product's look, `gusteau ref <name>` returns its saved sheet; if there is none, research that design and save one with `gusteau ref save <name> <file>` (`gusteau ref template` prints the outline).",
    ...(myc ? ["- `myc search <words>` finds components already built; reuse one before making another. A sheet item's id is the component's mycelium slug."] : []),
    "- When the request names another of the user's projects (\"like atlas\"), `gusteau like <project>` has its whole taste and where its code is (`--only ux` or `ui` for one side); `--keep` keeps it in this brief.",
    ...(type ? [] : ["- This project has no type yet. `gusteau type set <name>` says what it is (`gusteau types` lists them), so the taste for that type applies."]),
    "- `gusteau map`: each behaviour here and the look that carries it. A behaviour is learned with `--side ux --moment <moment>`, a look that carries one with `--serves <its topic>`.",
    "- `gusteau primer <name>` has the design basics.",
  ]);
  return out.join("\n") + "\n";
}
