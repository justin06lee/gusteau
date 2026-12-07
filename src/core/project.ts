import { existsSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { globalHome, projectDir, readJson, readYaml, writeYaml } from "./store";

/**
 * `.gusteau/project.yaml`: what kind of project this is, its name, and where its design sheet and review file live.
 * A product that ships on several platforms (a website, a desktop app, a mobile app) lists them under `platforms`,
 * each a folder with a `.gusteau/` of its own: its own tokens, sheet and review. A platform's
 * project.yaml names its `platform`, its `form` and the `product` it belongs to; `code` lists the folders its
 * code is in, when that isn't the platform's own folder.
 */
export type ProjectConfig = {
  kind?: string; name?: string; review?: string; sheet?: string | string[];
  /** Left by gusteau 0.4, when `myc play` stood in for the sheet; `sheet init` takes it out. */
  sheetBy?: "mycelium";
  platforms?: Record<string, string>;
  platform?: string; form?: Form; product?: string; code?: string[];
};

/** What a platform is used with, which decides its scale: a pointer and small type, or fingers. */
export const FORMS = ["web", "desktop", "mobile"] as const;
export type Form = (typeof FORMS)[number];

/** A platform's form from its name: "ios" is mobile, "electron" is desktop; anything else is web. */
export function formOf(name: string): Form {
  if (/\b(mobile|ios|android|iphone|ipad|phone|tablet|react-?native|expo|watch)\b/i.test(name)) return "mobile";
  if (/\b(desktop|mac(os)?|windows|linux|electron|tauri|native|app-?kit)\b/i.test(name)) return "desktop";
  return "web";
}

const path = (root?: string) => join(projectDir(root), "project.yaml");
export const loadProject = (root?: string) => readYaml<ProjectConfig>(path(root), {});

export function saveProject(patch: ProjectConfig, root?: string) {
  // a key set to undefined is taken out
  writeYaml(path(root), Object.fromEntries(Object.entries({ ...loadProject(root), ...patch }).filter(([, v]) => v !== undefined)));
  register(root);
}

/** The product a folder belongs to: itself, or the product a platform names. */
export function productRoot(root = process.cwd()): string {
  const p = loadProject(root).product;
  return p ? resolve(root, p) : resolve(root);
}

/** The platform a folder is, if it is one. */
export const platformOf = (root = process.cwd()) => loadProject(root).platform;

/** A product's platforms, each with its folder. */
export function platformRoots(root = process.cwd()): { name: string; root: string; form: Form }[] {
  const product = productRoot(root);
  return Object.entries(loadProject(product).platforms ?? {}).map(([name, dir]) => {
    const r = resolve(product, dir);
    return { name, root: r, form: loadProject(r).form ?? formOf(name) };
  });
}

/** The folder to work in: a platform of this product by name, or the folder itself. */
export function resolveRoot(root = process.cwd(), platform?: string): string {
  if (!platform) return resolve(root);
  const all = platformRoots(root);
  const hit = all.find((p) => p.name === platform);
  if (!hit) throw new Error(all.length ? `no platform "${platform}"; this product has ${all.map((p) => p.name).join(", ")}` : `no platform "${platform}": add one with gusteau platform add ${platform}`);
  return hit.root;
}

/** The product's name: as set, else as its tokens call it, else its folder's. A platform goes by its product's name. */
export function projectName(root = process.cwd()): string {
  const product = productRoot(root);
  return loadProject(product).name ?? readJson<{ name?: string } | null>(join(projectDir(product), "tokens.json"), null)?.name ?? basename(product);
}

/** The design sheet's review file: as set in project.yaml, else `design/review.json`, else an older `.gusteau/review.json`. */
export function reviewPath(root = process.cwd()): string {
  const set = loadProject(root).review;
  if (set) return resolve(root, set);
  for (const p of ["design/review.json", ".gusteau/review.json"]) if (existsSync(join(root, p))) return join(resolve(root), p);
  return join(resolve(root), "design", "review.json");
}

/** Where the code is: the `code` folders a platform names, else the folder itself. */
export const codeRoots = (root = process.cwd()) => (loadProject(root).code ?? ["."]).map((c) => resolve(root, c));

/** Every product gusteau has kept taste for, so evidence can be weighed across them. Platforms count as their product. */
export type Known = { name: string; root: string };
const registryPath = () => join(globalHome(), "projects.yaml");

export function register(root = process.cwd()) {
  const abs = productRoot(root);
  const all = readYaml<Known[]>(registryPath(), []);
  if (all.some((p) => p.root === abs)) return;
  writeYaml(registryPath(), [...all, { name: projectName(abs), root: abs }]);
}

/** Registered products and the ones `init` remembered, once each. */
export function knownProjects(): Known[] {
  const history = readYaml<{ project: string; root: string }[]>(join(globalHome(), "history.yaml"), []);
  const out = new Map<string, Known>();
  for (const p of [...readYaml<Known[]>(registryPath(), []), ...history.map((h) => ({ name: h.project, root: h.root }))])
    if (!out.has(p.root)) out.set(p.root, { name: p.name, root: p.root });
  return [...out.values()];
}

/** A path from the product to a platform, as project.yaml keeps it. */
export const relFrom = (from: string, to: string) => relative(from, to) || ".";
