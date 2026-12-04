import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { globalHome, projectDir, readJson, readYaml, writeYaml } from "./store";

/** `.gusteau/project.yaml`: what kind of project this is, its name, and where its design sheet and review file live. */
export type ProjectConfig = { kind?: string; name?: string; review?: string; sheet?: string | string[] };

const path = (root?: string) => join(projectDir(root), "project.yaml");
export const loadProject = (root?: string) => readYaml<ProjectConfig>(path(root), {});

export function saveProject(patch: ProjectConfig, root?: string) {
  writeYaml(path(root), { ...loadProject(root), ...patch });
  register(root);
}

/** The project's name: as set, else as its tokens call it, else its folder's. */
export function projectName(root = process.cwd()): string {
  return loadProject(root).name ?? readJson<{ name?: string } | null>(join(projectDir(root), "tokens.json"), null)?.name ?? basename(resolve(root));
}

/** The design sheet's review file: as set in project.yaml, else `design/review.json`, else an older `.gusteau/review.json`. */
export function reviewPath(root = process.cwd()): string {
  const set = loadProject(root).review;
  if (set) return resolve(root, set);
  for (const p of ["design/review.json", ".gusteau/review.json"]) if (existsSync(join(root, p))) return join(resolve(root), p);
  return join(resolve(root), "design", "review.json");
}

/** Every project gusteau has kept taste for, so evidence can be weighed across them. */
export type Known = { name: string; root: string };
const registryPath = () => join(globalHome(), "projects.yaml");

export function register(root = process.cwd()) {
  const abs = resolve(root);
  const all = readYaml<Known[]>(registryPath(), []);
  if (all.some((p) => p.root === abs)) return;
  writeYaml(registryPath(), [...all, { name: projectName(abs), root: abs }]);
}

/** Registered projects and the ones `init` remembered, once each. */
export function knownProjects(): Known[] {
  const history = readYaml<{ project: string; root: string }[]>(join(globalHome(), "history.yaml"), []);
  const out = new Map<string, Known>();
  for (const p of [...readYaml<Known[]>(registryPath(), []), ...history.map((h) => ({ name: h.project, root: h.root }))])
    if (!out.has(p.root)) out.set(p.root, { name: p.name, root: p.root });
  return [...out.values()];
}
