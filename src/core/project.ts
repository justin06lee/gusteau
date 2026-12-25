import { existsSync, lstatSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";
import { globalHome, projectDir, readJson, readYaml, slugify, writeYaml } from "./store";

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
  /** What this is, in the user's own types (harness, website, app…): taste is kept per type. A platform may have its own. */
  type?: string;
  /** Other projects whose taste this one draws on, by name ("atlas", "atlas:desktop"): their taste rides in the brief. */
  like?: string[];
  /** A profile kept in gusteau's home for a project not set up yet: where the project itself is, if known. */
  home?: string;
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

const real = (p: string) => { try { return realpathSync(p); } catch { return resolve(p); } };
const TEMP = () => [tmpdir(), "/tmp", "/private/tmp", "/var/folders", "/private/var/folders"].map(real);
const under = (p: string, dirs: string[]) => dirs.some((t) => p === t || p.startsWith(t + sep));
/**
 * A folder that won't be there tomorrow: the system's temp folders. Taste kept there isn't a project's. (When
 * gusteau's own home is a temp folder, a sandbox or a test, everything in it counts.)
 */
export function isTemp(root: string): boolean {
  if (under(real(globalHome()), TEMP())) return false;
  return under(real(root), TEMP());
}

/** The repository a git worktree belongs to (its `.git` is a file pointing there), else the folder itself. */
export function mainWorktree(root: string): string {
  try {
    const git = join(root, ".git");
    if (!lstatSync(git).isFile()) return root;
    const m = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(readFileSync(git, "utf8"));
    return m ? resolve(root, m[1]!) : root;
  } catch { return root; }
}

/**
 * Is this folder a product of its own? Not a temp folder, not a git worktree (that is its repository's checkout),
 * and not the folder gusteau's home sits in: run from there, "the project's taste" would be the global taste itself.
 */
const isProduct = (abs: string) => !isTemp(abs) && mainWorktree(abs) === abs && real(projectDir(abs)) !== real(globalHome());

/** Remember a product, by name. A platform is remembered as its product. */
export function register(root = process.cwd()) {
  const abs = productRoot(root);
  if (!isProduct(abs)) return;
  const all = readYaml<Known[]>(registryPath(), []);
  if (all.some((p) => p.root === abs)) return;
  writeYaml(registryPath(), [...all, { name: projectName(abs), root: abs }]);
}

/**
 * Registered products and the ones `init` remembered, once each. A folder remembered before it became a
 * platform counts as its product, so one product is never weighed as two that agree with each other.
 */
export function knownProjects(): Known[] {
  const history = readYaml<{ project: string; root: string }[]>(join(globalHome(), "history.yaml"), []);
  const out = new Map<string, Known>();
  for (const p of [...readYaml<Known[]>(registryPath(), []), ...history.map((h) => ({ name: h.project, root: h.root }))]) {
    const root = productRoot(p.root);
    if (out.has(root) || !isProduct(root)) continue;
    out.set(root, { name: root === p.root ? p.name : projectName(root), root });
  }
  return [...out.values()];
}

/** Where gusteau keeps taste for a project it hasn't been set up in: a folder in its home, by the project's name. */
export const profileRoot = (name: string) => join(globalHome(), "projects", slugify(name));

/**
 * A project by the name the user calls it ("atlas"), and optionally one of its platforms ("atlas:desktop").
 * The one set up with a `.gusteau/` wins over a profile kept in gusteau's home; null when nothing goes by that name.
 */
export function findProject(ref: string): { name: string; root: string; platform?: string } | null {
  const [name, platform] = ref.split(":") as [string, string?];
  const want = slugify(name);
  const hits = knownProjects().filter((k) => slugify(k.name) === want || slugify(basename(k.root)) === want)
    .filter((k) => existsSync(join(k.root, ".gusteau")))
    .sort((a, b) => Number(isProfile(a.root)) - Number(isProfile(b.root)) || a.root.length - b.root.length);
  const hit = hits[0] ?? (existsSync(join(profileRoot(name), ".gusteau")) ? { name, root: profileRoot(name) } : null);
  if (!hit) return null;
  if (!platform) return { name: hit.name, root: hit.root };
  const p = platformRoots(hit.root).find((x) => x.name === platform);
  return p ? { name: hit.name, root: p.root, platform } : null;
}

/** Is this taste kept in gusteau's home, for a project gusteau isn't set up in? */
export const isProfile = (root: string) => resolve(root).startsWith(join(globalHome(), "projects") + sep);

/**
 * The folder a project's taste is kept in, by its name: the project itself when gusteau is set up there, else a
 * profile in gusteau's home, made on first use. So taste can be kept for a project from anywhere, and for one
 * that has no `.gusteau/` yet. `home` is where the project's code is, when known.
 */
export function projectByName(ref: string, home?: string): string {
  const hit = findProject(ref);
  if (hit) return hit.root;
  const [name, platform] = ref.split(":");
  if (platform) throw new Error(`${name} has no platform "${platform}"`);
  const root = profileRoot(name!);
  writeYaml(join(projectDir(root), "project.yaml"), { name, ...(home ? { home } : {}) });
  const all = readYaml<Known[]>(registryPath(), []);
  if (!all.some((p) => p.root === root)) writeYaml(registryPath(), [...all, { name, root }]);
  return root;
}

/** Forget products whose folder is gone or was a temp folder; a profile in gusteau's home stays. Returns what was dropped. */
export function pruneProjects(): Known[] {
  const all = readYaml<Known[]>(registryPath(), []);
  // gone, temp, a worktree, the home folder, or a folder that has since become a platform of another product
  const keep = all.filter((p) => existsSync(p.root) && isProduct(p.root) && productRoot(p.root) === p.root);
  if (keep.length !== all.length) writeYaml(registryPath(), keep);
  return all.filter((p) => !keep.includes(p));
}

/** The profile gusteau's home holds for a project by this name, if it was kept before the project was set up. */
export function profileFor(name: string): string | null {
  const root = profileRoot(name);
  return existsSync(join(root, ".gusteau")) ? root : null;
}

/** A path from the product to a platform, as project.yaml keeps it. */
export const relFrom = (from: string, to: string) => relative(from, to) || ".";

/** The profile kept in gusteau's home for the project whose code is in this folder. */
const profileOf = (folder: string): string | null =>
  knownProjects().find((k) => isProfile(k.root) && loadProject(k.root).home && resolve(loadProject(k.root).home!) === resolve(folder))?.root ?? null;

/**
 * Where a folder's taste is kept: the folder itself, or, when gusteau isn't set up there, the profile its home
 * holds for it. A folder that got a `.gusteau/` of its own beside a profile takes the profile in: one project's
 * taste is never in two places.
 */
export function tasteRoot(folder: string): string {
  if (isProfile(folder)) return folder;
  const profile = profileOf(folder);
  if (!profile) return folder;
  if (!existsSync(join(folder, ".gusteau"))) return profile;
  adoptProfile(profile, folder);
  return folder;
}

/**
 * A profile gusteau's home kept becomes the project's own: its prefs and rejections move into the project's
 * `.gusteau/`, beside any already there, its type comes along, and the registry points here. Returns how many prefs
 * the project then holds.
 */
export function adoptProfile(profile: string, root: string): number | null {
  if (resolve(profile) === resolve(root)) return null;
  const from = projectDir(profile), to = projectDir(root);
  for (const f of ["prefs.yaml", "rejections.yaml"]) {
    const kept = readYaml<{ id: string }[] | null>(join(from, f), []) ?? [], here = readYaml<{ id: string }[] | null>(join(to, f), []) ?? [];
    if (kept.length) writeYaml(join(to, f), [...kept, ...here.filter((x) => !kept.some((k) => k.id === x.id))]);
  }
  const { type, kind, like } = loadProject(profile), now = loadProject(root);
  rmSync(profile, { recursive: true, force: true });
  writeYaml(registryPath(), readYaml<Known[]>(registryPath(), []).filter((p) => resolve(p.root) !== resolve(profile)));
  saveProject({ ...(type && !now.type ? { type } : {}), ...(kind && !now.kind ? { kind } : {}), ...(like && !now.like ? { like } : {}) }, root); // registers this folder
  return readYaml<unknown[]>(join(to, "prefs.yaml"), []).length;
}
