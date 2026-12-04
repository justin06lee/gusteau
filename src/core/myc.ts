import { existsSync } from "node:fs";
import { join } from "node:path";
import { productRoot } from "./project";
import type { Failure } from "./tokens";

/** The levels of the design sheet, smallest first; tokens sit before them. */
export const LEVELS = ["atom", "molecule", "organism", "template", "page"] as const;
export type Level = (typeof LEVELS)[number];

/**
 * mycelium (`myc`) keeps a project's components: their code, where each sits on the design sheet, and the
 * approved version of each. gusteau keeps the taste, the tokens and the review. This is what `myc sheet --json`
 * says, the part gusteau reads.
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

/** What check says of the sheet: components in the code that aren't on it, and ones on it with no level. */
export function sheetFailures(sheet: MycSheet | null): Failure[] {
  if (!sheet) return [];
  return [
    ...sheet.inbox.map((c) => ({ severity: 1, rule: "sheet.inbox", where: `${c.file}#${c.symbol}`, message: "a component in the code that isn't on the design sheet", fix: `myc add ${c.suggested} ${c.file}#${c.symbol} --level <level>` })),
    ...sheet.items.filter((i) => !i.level).map((i) => ({ severity: 1, rule: "sheet.level", where: i.slug, message: `"${i.name}" is on the sheet with no level`, fix: `myc edit ${i.slug} --level atom|molecule|organism|template|page` })),
  ];
}
