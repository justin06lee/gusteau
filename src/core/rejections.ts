import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { appliesTo, loadKind, type Kind } from "./kind";
import { platformOf, productRoot } from "./project";
import { globalHome, projectDir, readYaml, shortId, slugify, writeYaml } from "./store";
import { typeDir, typeOf } from "./types";

/** Something tried and turned down: the strongest taste signal, kept apart from what the user asked for. */
export type Rejection = {
  id: string; tried: string; said?: string; instead?: string; when?: string;
  scope: "global" | "type" | "project" | "platform"; kinds?: Kind[]; source?: "review" | "decision" | "manual";
  /** For a type's rejection: the type. */
  type?: string;
};

/** Global, a type's, the product's (every platform), or one platform's; outside a platform, platform means the product. */
const path = (scope: Rejection["scope"], root?: string, type?: string): string | null =>
  scope === "global" ? join(globalHome(), "rejections.yaml")
  : scope === "type" ? ((type ??= typeOf(root)) ? join(typeDir(type!), "rejections.yaml") : null)
  : scope === "platform" && platformOf(root) ? join(projectDir(root), "rejections.yaml")
  : join(projectDir(productRoot(root)), "rejections.yaml");
export function loadRejections(scope: Rejection["scope"], root?: string, type?: string): Rejection[] {
  const f = path(scope, root, type);
  return f ? readYaml<Rejection[]>(f, []) : [];
}

export function addRejection(r: Omit<Rejection, "id"> & { id?: string }, root?: string): Rejection {
  const rej = { ...r, id: r.id ?? shortId("r", r.scope + (r.type ?? "") + r.tried), when: r.when ?? new Date().toISOString().slice(0, 10) } as Rejection;
  if (rej.scope === "type") rej.type = slugify(rej.type ?? typeOf(root) ?? "");
  const f = path(rej.scope, root, rej.type);
  if (!f) throw new Error("a type's rejection needs a type: say what this project is (gusteau type set <name>), or pass --type");
  const all = loadRejections(rej.scope, root, rej.type).filter((x) => x.id !== rej.id);
  writeYaml(f, [...all, rej]);
  return rej;
}

/** Take a rejection away for good: one recorded by mistake. Looked for here, in this project's type, in every type and globally. */
export function forgetRejection(id: string, root?: string): Rejection | null {
  const types = readdirTypes();
  const places: [Rejection["scope"], string | undefined][] = [["platform", undefined], ["project", undefined], ["type", undefined], ["global", undefined], ...types.map((t) => ["type", t] as [Rejection["scope"], string])];
  for (const [scope, type] of places) {
    const f = path(scope, root, type);
    if (!f) continue;
    const all = readYaml<Rejection[]>(f, []);
    const hit = all.find((r) => r.id === id);
    if (!hit) continue;
    writeYaml(f, all.filter((r) => r.id !== id));
    return hit;
  }
  return null;
}
const readdirTypes = (): string[] => {
  const dir = join(globalHome(), "types");
  return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
};

/** This platform's rejections, then the product's, then its type's, then the global ones, for this kind of project. */
export function effectiveRejections(root?: string, kind: Kind = loadKind(root)): Rejection[] {
  return [...(platformOf(root) ? loadRejections("platform", root) : []), ...loadRejections("project", root), ...loadRejections("type", root), ...loadRejections("global")].filter((r) => appliesTo(r, kind));
}
