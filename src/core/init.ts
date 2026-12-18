import { cpSync, existsSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { summarizeTokens } from "./brief";
import { kindFrom, saveKind, type Kind } from "./kind";
import { isActive, loadPrefs } from "./prefs";
import { findProject, loadProject, profileFor, saveProject } from "./project";
import { loadRules } from "./rules";
import { projectDir, readYaml, writeJson, writeText, writeYaml, globalHome } from "./store";
import { fontReason, generateTokens, loadTokens, remember, type Tokens } from "./tokens";
import { typeFrom, typeNamed, type TypeDef } from "./types";

export type InitResult = { dir: string; tokens: Tokens; fonts: string; kind: Kind; type?: string; like?: string; adopted?: number };

/** The name the request gives the project: "a recipe box called Mise" → "Mise". */
export function nameFrom(request: string): string | undefined {
  const m = request.match(/\b(?:called|named)\s+(?:["“'‘]([^"”'’]+)["”'’]|([A-Z][\w-]*(?:\s+[A-Z][\w-]*)*|[\w-]+))/);
  return (m?.[1] ?? m?.[2])?.trim();
}

/** Set up a project's sheet from the global rules and the user's request. */
export function initProject(root: string, request: string, opts: { name?: string; force?: boolean; kind?: Kind; type?: string; like?: string } = {}): InitResult {
  root = resolve(root);
  const dir = projectDir(root);
  if (existsSync(join(dir, "tokens.json")) && !opts.force) throw new Error(`${dir} already has tokens; pass --force to replace them`);
  const name = opts.name ?? nameFrom(request) ?? basename(root);
  // what it is, in the user's types: said, else read from the request
  let type: TypeDef | undefined;
  if (opts.type && !(type = typeNamed(opts.type))) throw new Error(`no type "${opts.type}": gusteau types lists them, gusteau type add makes one`);
  type ??= typeFrom(request);
  // another project to start from: its colors, fonts, corners and motion, at this project's own scale
  const from = opts.like ? findProject(opts.like) : null;
  if (opts.like && !from) throw new Error(`no project "${opts.like}": gusteau projects lists the ones known`);
  const base = from ? loadTokens(from.root) : null;
  // the user's taste, everywhere and for this type of thing, shapes the fonts and scales as much as the request does
  const taste = [...loadPrefs("global"), ...(type ? loadPrefs("type", root, type.name) : [])].filter(isActive).map((p) => `${p.says} ${p.why ?? ""}`).join("\n");
  const made = generateTokens(name, request, loadRules(), root, taste);
  const tokens: Tokens = base ? { ...made, color: base.color, font: base.font, radius: base.radius, motion: base.motion } : made;
  const fonts = base ? `as in ${from!.name}: ${tokens.font.heading} / ${tokens.font.body}` : fontReason(tokens.font, request + "\n" + taste);

  const kind = opts.kind ?? type?.kind ?? kindFrom(request);

  writeJson(join(dir, "tokens.json"), tokens);
  saveKind(kind, root);
  if (type) saveProject({ type: type.name }, root);
  if (opts.like) saveProject({ like: [...new Set([...(loadProject(root).like ?? []), opts.like])] }, root);
  writeText(join(dir, "DESIGN.md"), [
    `# ${name}`, "",
    "## Goal", "", request.trim(), "",
    "## Principles", "",
    "- One main action per screen, and it is the most visible thing on it.",
    "- Hierarchy comes from size, weight and space before color.",
    "- The accent marks what should stand out, nothing else.", "",
    "## Tokens", "", summarizeTokens(tokens), "",
    "## Fonts", "", fonts, "",
  ].join("\n"));
  // proposed, not accepted: learn --from-project turns it into a pref only once the user accepts it
  writeText(join(dir, "DECISIONS.md"), [
    "# Decisions", "",
    "Each entry: `## <title>`, then `Status:` and `Id:` lines, then `**Why:**` and `**Instead of:**` paragraphs.", "",
    `## Fonts: ${tokens.font.heading} / ${tokens.font.body}`,
    "Status: proposed",
    "Id: d-fonts", "",
    `**Why:** ${fonts}`, "",
  ].join("\n"));
  // taste kept for this project before it was set up (read from old conversations) moves in with it
  const adopted = adoptProfile(name, root);
  if (adopted == null && !existsSync(join(dir, "prefs.yaml"))) writeYaml(join(dir, "prefs.yaml"), []);

  remember({ project: name, root, fonts: [tokens.font.heading, tokens.font.body, tokens.font.mono], accentHue: hueOf(tokens.color.accent), at: new Date().toISOString() });
  return { dir, tokens, fonts, kind, type: loadProject(root).type, like: opts.like, ...(adopted != null ? { adopted } : {}) };
}

/**
 * A profile gusteau's home kept for a project by this name becomes the project's own: its prefs and rejections
 * move into the new `.gusteau/`, its type comes along, and the registry points here. Returns how many prefs moved.
 */
function adoptProfile(name: string, root: string): number | null {
  const profile = profileFor(name);
  if (!profile || resolve(profile) === resolve(root)) return null;
  const from = projectDir(profile), to = projectDir(root);
  for (const f of ["prefs.yaml", "rejections.yaml"]) if (existsSync(join(from, f)) && (!existsSync(join(to, f)) || readYaml<unknown[]>(join(to, f), []).length === 0)) cpSync(join(from, f), join(to, f));
  const kept = loadProject(profile);
  if (kept.type && !loadProject(root).type) saveProject({ type: kept.type }, root);
  rmSync(profile, { recursive: true, force: true });
  const registry = join(globalHome(), "projects.yaml");
  writeYaml(registry, readYaml<{ name: string; root: string }[]>(registry, []).filter((p) => resolve(p.root) !== resolve(profile)));
  saveProject({}, root); // registers this folder
  return readYaml<unknown[]>(join(to, "prefs.yaml"), []).length;
}

function hueOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
}
