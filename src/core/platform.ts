import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadKind, rulesFor, type Kind } from "./kind";
import { formOf, FORMS, loadProject, platformRoots, productRoot, relFrom, saveProject, type Form } from "./project";
import { loadRules } from "./rules";
import { projectDir, readYaml, writeJson, writeYaml } from "./store";
import { loadTokens, platformTokens, tokensPath, type Tokens } from "./tokens";

export { FORMS };
export type AddedPlatform = { name: string; root: string; form: Form; tokens: Tokens; kept: boolean };

/** Where a platform's folder is when none is given: its code's folder if there is one, else a folder of its own. */
function defaultDir(product: string, name: string): string {
  for (const d of [`apps/${name}`, `packages/${name}`, name]) if (existsSync(join(product, d))) return join(product, d);
  return join(product, "platforms", name);
}

/**
 * Give a product a platform: a website, a desktop app, a mobile app. Each has a `.gusteau/` of its own, so its
 * own tokens, design sheet and review, never merged with another platform's. Its tokens carry the
 * product's brand (colors, fonts, corners, motion) at the scale its form calls for. Tokens already there are kept
 * unless `force`.
 */
export function addPlatform(root: string, name: string, opts: { dir?: string; form?: Form; code?: string[]; kind?: Kind; force?: boolean } = {}): AddedPlatform {
  const product = productRoot(root);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(`a platform's name is lower case, digits and hyphens: "${name}"`);
  const base = loadTokens(product);
  if (!base) throw new Error(`${product} has no tokens yet: gusteau init "<what you're building>" first, then add its platforms`);
  const known = loadProject(product).platforms?.[name];
  const dir = opts.dir ? resolve(product, opts.dir) : known ? resolve(product, known) : defaultDir(product, name);
  if (dir === product) throw new Error("a platform needs a folder of its own (pass --dir), so its tokens and sheet stay apart from the others'");
  const taken = platformRoots(product).find((p) => p.root === dir && p.name !== name);
  if (taken) throw new Error(`${dir} is already the ${taken.name} platform`);
  const form = opts.form ?? formOf(name);
  const tokens = platformTokens(base, form, rulesFor(loadRules(), opts.kind ?? loadKind(product), form));
  const kept = existsSync(tokensPath(dir)) && !opts.force;
  if (!kept) writeJson(tokensPath(dir), { ...tokens, name: base.name });
  // taste the folder kept while it stood on its own is this platform's now
  for (const file of ["prefs.yaml", "rejections.yaml"]) {
    const path = join(projectDir(dir), file);
    const kept = readYaml<{ scope?: string }[]>(path, []);
    if (kept.some((x) => x.scope === "project")) writeYaml(path, kept.map((x) => (x.scope === "project" ? { ...x, scope: "platform" } : x)));
  }
  saveProject({ platform: name, form, product: relFrom(dir, product), ...(opts.code ? { code: opts.code.map((c) => relFrom(dir, resolve(product, c))) } : {}), ...(opts.kind ? { kind: opts.kind } : {}) }, dir);
  saveProject({ platforms: { ...(loadProject(product).platforms ?? {}), [name]: relFrom(product, dir) } }, product);
  return { name, root: dir, form, tokens: kept ? loadTokens(dir)! : tokens, kept };
}
