import { join, relative } from "node:path";
import { section, summarizeTokens } from "./brief";
import { loadKind } from "./kind";
import { isActive, loadPrefs, parseDecisions, support, type Pref } from "./prefs";
import { findProject, isProfile, knownProjects, loadProject, platformRoots, saveProject } from "./project";
import { loadRejections, type Rejection } from "./rejections";
import { projectDir, readText } from "./store";
import { loadTokens } from "./tokens";
import { typeOf } from "./types";
import { sheetPaths } from "./audit";
import { isSide, uxMap } from "./ux";

/**
 * Another project's taste, asked for by name: "make it feel like atlas", "the menus, as in quill".
 * Everything that project settled: what it is, its tokens and fonts, what the user said of it, what they turned
 * down, and where its code and design sheet are, so an agent can read the real thing. Nothing of another project
 * reaches a brief unless it is asked for by name; then all of it is on hand.
 */
export const PARTS = ["tokens", "prefs", "rejections", "decisions", "where", "ux", "ui"] as const;
export type Part = (typeof PARTS)[number];

/** A pref as a line; `from` names the project a bare `see` path is in, for a reader somewhere else. */
const prefLine = (p: Pref, from?: string) => `- ${p.says}${p.why ? ` (${p.why})` : ""}${p.strength === "hard" ? " [hard]" : ""}${support(p) > 1 ? ` ×${support(p)}` : ""}${p.see?.length ? `; see ${p.see.map((x) => (from && !x.includes(":") ? `${from}:${x}` : x)).join(", ")}` : ""}`;
const rejLine = (r: Rejection) => `- ${r.tried}${r.said ? `: "${r.said}"` : ""}${r.instead ? `. Went with: ${r.instead}` : ""}`;
const RANK = { hard: 0, strong: 1, lean: 2 } as const;
export const byStrength = (a: Pref, b: Pref) => RANK[a.strength] - RANK[b.strength] || support(b) - support(a);

/** What a project (or one platform of it) holds, read from where its taste is kept. */
function held(root: string) {
  const live = (ps: Pref[]) => ps.filter(isActive).sort(byStrength);
  const platform = !!loadProject(root).platform;
  return {
    tokens: loadTokens(root),
    prefs: platform ? [...live(loadPrefs("project", root)), ...live(loadPrefs("platform", root))] : live(loadPrefs("project", root)),
    rejections: [...loadRejections("project", root), ...(platform ? loadRejections("platform", root) : [])],
  };
}

/**
 * What a project's prefs say, set out as how it works (each behaviour with the look that carries it) and the rest.
 * A look there may carry a behaviour kept wider than the project: the behaviour is said with it.
 */
function sides(prefs: Pref[], ux: boolean, ui: boolean, root: string, from?: string): { works: string[]; looks: string[] } {
  const mine = new Set(prefs.map((p) => p.id));
  const wider = [...loadPrefs("type", root), ...loadPrefs("global")].filter((p) => isActive(p) && isSide("ux")(p) && !prefs.some((q) => q.topic && q.topic === p.topic && isSide("ux")(q)));
  const map = uxMap([...prefs, ...wider]).map((m) => ({ ...m, rows: m.rows.filter((r) => mine.has(r.ux.id) || r.ui.length) })), works: string[] = [];
  const carried = new Set(map.flatMap((m) => [...m.rows.flatMap((r) => r.ui), ...m.ui]).map((p) => p.id));
  for (const m of map) {
    for (const r of m.rows) works.push(`${prefLine(r.ux, from)} (${m.moment.name})`, ...r.ui.map((p) => `  - shows as: ${prefLine(p, from).slice(2)}`));
    for (const p of m.ui) works.push(`- ${m.moment.name} shows as: ${prefLine(p, from).slice(2)}`);
  }
  const rest = prefs.filter((p) => !isSide("ux")(p) && (ux ? !carried.has(p.id) : true));
  return { works: ux ? works : [], looks: ui ? rest.map((p) => prefLine(p, from)) : [] };
}

/**
 * The project's full taste as markdown, or null when nothing goes by that name. `only` narrows it: to parts of what
 * is kept, and to one side of it (`ux`: how it works, with the looks that carry it; `ui`: how it looks).
 */
export function tasteOf(ref: string, only: Part[] = [...PARTS]): string | null {
  // a side named alone is its prefs, with where to look; prefs named alone are both sides
  const bySide = only.includes("ux") || only.includes("ui"), ux = only.includes("ux") || !bySide, ui = only.includes("ui") || !bySide;
  if (bySide && !only.includes("prefs")) only = [...only, "prefs"];
  const hit = findProject(ref);
  if (!hit) return null;
  const { root } = hit;
  const set = loadProject(root);
  const product = set.product ? join(root, set.product) : root;
  const dir = projectDir(product);
  const design = readText(join(dir, "DESIGN.md")) ?? "";
  const has = (p: Part) => only.includes(p);
  const own = held(root);
  const platforms = hit.platform ? [] : platformRoots(root);
  const type = typeOf(root);
  const out = [`# The taste of ${hit.name}${hit.platform ? `, ${hit.platform}` : ""}`, ""];
  const add = (title: string, lines: string[]) => lines.length && out.push(`## ${title}`, ...lines, "");
  add("What it is", [
    ...(section(design, "Goal") ? [section(design, "Goal")] : []),
    `Type: ${type ?? "not said"}. Kind: ${loadKind(root)}.${platforms.length ? ` Platforms: ${platforms.map((p) => `${p.name} (${typeOf(p.root) ?? p.form})`).join(", ")}; ask for one with ${hit.name}:<platform>.` : ""}`,
  ]);
  if (has("tokens")) {
    add("Tokens", own.tokens ? [`- ${summarizeTokens(own.tokens)}`, `- colors: ${Object.entries(own.tokens.color).map(([k, v]) => `${k} ${v}`).join(", ")}`, ...(section(design, "Fonts") ? [`- fonts: ${section(design, "Fonts")}`] : [])] : []);
    for (const p of platforms) { const t = loadTokens(p.root); if (t) add(`Tokens, ${p.name}`, [`- ${summarizeTokens(t)}`, `- colors: ${Object.entries(t.color).map(([k, v]) => `${k} ${v}`).join(", ")}`]); }
  }
  if (has("prefs")) {
    const said = (prefs: Pref[], on = "") => { const s = sides(prefs, ux, ui, root); add(`How it works${on}`, s.works); add(`${ui && !ux ? "How it looks" : "What the user said of it"}${on}`, s.looks); };
    said(own.prefs);
    for (const p of platforms) said(loadPrefs("platform", p.root).filter(isActive).sort(byStrength), `, on ${p.name}`);
  }
  if (has("decisions")) add("Decisions", parseDecisions(readText(join(dir, "DECISIONS.md")) ?? "").filter((d) => /accept/i.test(d.status)).map((d) => `- ${d.title}${d.why ? ` (${d.why})` : ""}`));
  if (has("rejections")) add("Tried and turned down", [...own.rejections, ...platforms.flatMap((p) => loadRejections("platform", p.root))].map(rejLine));
  if (has("where")) {
    const code = set.home ?? root;
    const sheets = [root, ...platforms.map((p) => p.root)].flatMap((r) => sheetPaths(r).map((f) => relative(code, f)));
    add("Where to look", [
      `- its code: ${code}${set.home ? " (taste kept in gusteau's home; the project isn't set up with gusteau)" : ""}`,
      ...(sheets.length ? [`- its design sheet, every piece drawn with sample data: ${sheets.join(", ")}`] : []),
      ...(own.tokens ? [`- its tokens: ${relative(code, join(projectDir(root), "tokens.json"))}`] : []),
      "- Read the real components before copying a look: the sheet says which file each piece is.",
    ]);
  }
  return out.join("\n").trimEnd() + "\n";
}

/** The short form a brief carries for each project this one draws on. */
export function drawnFrom(ref: string): string[] {
  const hit = findProject(ref);
  if (!hit) return [`- ${ref}: no project by that name is known (\`gusteau projects\` lists them)`];
  const own = held(hit.root);
  const type = typeOf(hit.root);
  return [
    ...(type ? [`- It is ${/^[aeiou]/.test(type) ? "an" : "a"} ${type}.`] : []),
    ...(own.tokens ? [`- Its tokens: ${summarizeTokens(own.tokens)}`] : []),
    ...(({ works, looks }) => [...works, ...looks])(sides(own.prefs, true, true, hit.root, hit.name)),
    ...own.rejections.map((r) => `- turned down there: ${r.tried}${r.instead ? ` (went with ${r.instead})` : ""}`),
    `- \`gusteau like ${ref}\` has all of it, with where its code and design sheet are. Take what fits; this project's own taste comes first.`,
  ];
}

/** Keep (or stop keeping) another project as one this project draws on: its taste rides in every brief here. */
export function keepLike(ref: string, root?: string, drop = false): string[] {
  if (!drop && !findProject(ref)) throw new Error(`no project "${ref}": gusteau projects lists the ones known`);
  const now = loadProject(root).like ?? [];
  const next = drop ? now.filter((x) => x !== ref) : [...new Set([...now, ref])];
  saveProject({ like: next.length ? next : undefined }, root);
  return next;
}

/** Every project gusteau knows by name, with what it is and how much taste it holds. */
export function listProjects(): { name: string; root: string; type?: string; prefs: number; platforms: string[]; setUp: boolean; profile: boolean }[] {
  return knownProjects().map((k) => ({
    name: k.name, root: loadProject(k.root).home ?? k.root, type: typeOf(k.root),
    prefs: [loadPrefs("project", k.root), ...platformRoots(k.root).map((p) => loadPrefs("platform", p.root))].flat().filter(isActive).length,
    platforms: platformRoots(k.root).map((p) => `${p.name}${typeOf(p.root) && typeOf(p.root) !== typeOf(k.root) ? ` (${typeOf(p.root)})` : ""}`),
    setUp: !isProfile(k.root) && !!loadTokens(k.root), profile: isProfile(k.root),
  }));
}
