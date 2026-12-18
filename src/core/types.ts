import { join } from "node:path";
import { KINDS, type Kind } from "./kind";
import { loadProject, productRoot, saveProject } from "./project";
import { globalHome, readYaml, slugify, writeYaml } from "./store";

/**
 * What the user is making, in their own words: a website, an app, an agent harness, a game. Taste differs by it:
 * what is right on a marketing site is wrong in a tool used all day. So taste is kept per type as well as per
 * project: `~/.gusteau/types/<name>/prefs.yaml`. The types are the user's own list (`types.yaml`); these are
 * only where it starts.
 */
export type TypeDef = {
  name: string;
  /** What counts as one, in a line. */
  is: string;
  /** Which rules bend for it: a website is `marketing`, a TUI `terminal`; everything else a `product`. */
  kind?: Kind;
  /** Words in a request that mean this type. */
  words?: string[];
};

export const STARTER_TYPES: TypeDef[] = [
  { name: "website", is: "A site people visit and read: a landing page, a marketing site, a portfolio, docs, a blog.", kind: "marketing", words: ["website", "landing page", "marketing site", "homepage", "portfolio", "blog", "docs site", "launch page"] },
  { name: "app", is: "A product people work in: a web app, a desktop app, a mobile app, a dashboard.", kind: "product", words: ["app", "dashboard", "web app", "desktop app", "mobile app", "admin", "tool"] },
  { name: "terminal", is: "A program in the terminal: a TUI or a CLI.", kind: "terminal", words: ["tui", "terminal", "cli", "command line"] },
];

const path = () => join(globalHome(), "types.yaml");
/** The user's types: their own list once they have one, else the starter set. */
export const loadTypes = (): TypeDef[] => readYaml<TypeDef[] | null>(path(), null) ?? STARTER_TYPES;
export const typeNamed = (name: string) => loadTypes().find((t) => t.name === slugify(name));
/** Where a type's taste is kept. */
export const typeDir = (name: string) => join(globalHome(), "types", slugify(name));

/** Add a type, or change what one is. */
export function saveType(t: TypeDef): TypeDef {
  const name = slugify(t.name);
  if (!name) throw new Error("a type needs a name");
  if (t.kind && !KINDS.includes(t.kind)) throw new Error(`a type's kind is one of ${KINDS.join(", ")}`);
  const all = loadTypes();
  const old = all.find((x) => x.name === name);
  const next: TypeDef = { ...old, ...Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined)), name } as TypeDef;
  if (!next.is) throw new Error(`say what a ${name} is: --is "<one line>"`);
  writeYaml(path(), [...all.filter((x) => x.name !== name), next]);
  return next;
}

/** What this project (or platform) is: its own type, else its product's. */
export function typeOf(root?: string): string | undefined {
  return loadProject(root).type ?? loadProject(productRoot(root)).type;
}

/** Say what a project is. The type must be one the user has; its kind becomes the project's unless one is set. */
export function setType(name: string, root?: string): TypeDef {
  const t = typeNamed(name);
  if (!t) throw new Error(`no type "${name}": the types are ${loadTypes().map((x) => x.name).join(", ")}. Add one with gusteau type add ${slugify(name)} --is "<what it is>"`);
  saveProject({ type: t.name, ...(t.kind && !loadProject(root).kind ? { kind: t.kind } : {}) }, root);
  return t;
}

/** The type a request means, by the words each type lists; the most specific (longest) match wins. */
export function typeFrom(request: string): TypeDef | undefined {
  let best: { t: TypeDef; len: number } | undefined;
  for (const t of loadTypes())
    for (const w of [t.name, ...(t.words ?? [])]) {
      if (!new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s-]+")}s?\\b`, "i").test(request)) continue;
      if (!best || w.length > best.len) best = { t, len: w.length };
    }
  return best?.t;
}
