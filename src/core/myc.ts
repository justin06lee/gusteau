import { existsSync } from "node:fs";
import { join } from "node:path";
import { productRoot } from "./project";

/** The levels of the design sheet, smallest first; tokens sit before them. */
export const LEVELS = ["atom", "molecule", "organism", "template", "page"] as const;
export type Level = (typeof LEVELS)[number];

/**
 * mycelium (`myc`) keeps a project's components: their code, and the version of each the user approved. gusteau
 * keeps the taste, the tokens, the design sheet and its review; the sheet's item ids are mycelium's slugs. This is
 * what `myc sheet --json` says, the part gusteau reads: what changed since the user approved it.
 */
export type MycItem = {
  slug: string; name: string; note?: string; level: Level | null; render?: string;
  verdict?: string | null; approved?: { snapshot: string; at: string };
  /** What changed since the user approved it: its own files, what it shares or draws on, where the approved one renders. */
  changed?: { own: string[]; other: string[]; before?: string };
};
export type MycSheet = { name: string; items: MycItem[]; inbox: { file: string; symbol: string; kind?: string; suggested: string }[] };

/** The `myc` command: $GUSTEAU_MYC, else on the PATH. */
export const mycBin = () => process.env.GUSTEAU_MYC ?? Bun.which("myc");

/** The folder mycelium keeps this project in: this one, or its product's. */
export function mycRoot(root = process.cwd()): string | null {
  for (const r of [root, productRoot(root)]) if (existsSync(join(r, ".mycelium"))) return r;
  return null;
}

/** mycelium is here: `myc` can be run and the project has a `.mycelium/`. */
export const hasMyc = (root = process.cwd()) => !!mycBin() && !!mycRoot(root);

/** The design sheet as mycelium has it, or null without mycelium (or when it can't say). */
export function mycSheet(root = process.cwd()): MycSheet | null {
  const bin = mycBin(), at = mycRoot(root);
  if (!bin || !at) return null;
  const r = Bun.spawnSync([bin, "sheet", "--json"], { cwd: at, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) return null;
  try {
    const s = JSON.parse(r.stdout.toString()) as MycSheet;
    return Array.isArray(s.items) ? { ...s, inbox: s.inbox ?? [] } : null;
  } catch { return null; }
}
