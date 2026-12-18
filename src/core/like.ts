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

/**
 * Another project's taste, asked for by name: "make it feel like atlas", "the menus, as in quill".
 * Everything that project settled: what it is, its tokens and fonts, what the user said of it, what they turned
 * down, and where its code and design sheet are, so an agent can read the real thing. Nothing of another project
 * reaches a brief unless it is asked for by name; then all of it is on hand.
 */
export const PARTS = ["tokens", "prefs", "rejections", "decisions", "where"] as const;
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

/** The project's full taste as markdown, or null when nothing goes by that name. */
export function tasteOf(ref: string, only: Part[] = [...PARTS]): string | null {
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
    add("What the user said of it", own.prefs.map((p) => prefLine(p)));
    for (const p of platforms) add(`On ${p.name}`, loadPrefs("platform", p.root).filter(isActive).sort(byStrength).map((x) => prefLine(x)));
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
    ...own.prefs.map((p) => prefLine(p, hit.name)),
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
