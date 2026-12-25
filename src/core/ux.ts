import { loadMoments, momentNamed, type Moment } from "./moments";
import type { Pref, Scope } from "./prefs";

/**
 * What a pref is about: how the thing works (`ux`: what happens, when, what it asks, what it remembers), how it
 * looks (`ui`: material, colour, type, shape, motion), or how the user likes to be worked with (`work`). All three
 * are kept, weighed and moved between levels the same way. What joins the first two is `serves`: a pref about how
 * something looks names the behaviour it carries, so the same behaviour can look one way in a terminal, another on
 * a website, and an agent reading what should happen reads how it shows with it.
 */
export type Side = "ux" | "ui" | "work";
export const SIDES: Side[] = ["ux", "ui", "work"];
export const SIDE_NAMES: Record<Side, string> = { ux: "how it works", ui: "how it looks", work: "how to work with them" };

const UI_AREAS = new Set("material motion look type color colors icons shape surface surfaces density layout edges shadow shadows text copy banner look motif material illustration hover buttons popover popovers inputs controls scale status theme indicator".split(" "));
const area = (p: Pick<Pref, "topic">) => p.topic?.toLowerCase().split(".")[0];

/** The side a pref is on, and whether anything says so: it is written down, or its links or topic tell. */
export function sideOf(p: Pick<Pref, "side" | "topic" | "moment" | "serves">, moments = loadMoments()): { side: Side; known: boolean } {
  if (p.side) return { side: p.side, known: true };
  if (p.serves?.length) return { side: "ui", known: true };
  if (p.moment) return { side: "ux", known: true };
  const a = area(p);
  if (a === "work" || a === "review") return { side: "work", known: true };
  if (momentNamed(a, moments)) return { side: "ux", known: true };
  return { side: "ui", known: !!a && UI_AREAS.has(a) };
}
export const isSide = (side: Side, moments = loadMoments()) => (p: Pref) => sideOf(p, moments).side === side;

/** The moment a UX pref is about: the one written down, else the one its topic names, else `always`. */
export const momentOf = (p: Pick<Pref, "moment" | "topic">, moments = loadMoments()): string =>
  momentNamed(p.moment, moments)?.name ?? p.moment ?? momentNamed(area(p), moments)?.name ?? "always";

/** One behaviour, and the looks that carry it here, narrowest level first. */
export type Carried = { ux: Pref; ui: Pref[] };
/** A moment: what should happen in it, how each shows, and looks kept for the moment as a whole. */
export type MomentTaste = { moment: Moment; rows: Carried[]; ui: Pref[] };

const WIDTH: Record<Scope, number> = { platform: 0, project: 1, type: 2, global: 3 };

/**
 * What the user wants to happen, by moment, each with the UI that carries it here. `prefs` is what holds for this
 * project, every level together. A look can serve a behaviour (its topic or id) or a whole moment (its name).
 */
export function uxMap(prefs: Pref[]): MomentTaste[] {
  const moments = loadMoments();
  const ux = prefs.filter(isSide("ux", moments));
  const looks = prefs.filter((p) => p.serves?.length && sideOf(p, moments).side !== "ux").sort((a, b) => WIDTH[a.scope] - WIDTH[b.scope]);
  const serves = (p: Pref, x: Pref) => p.serves!.some((s) => s === x.id || (!!x.topic && s === x.topic));
  const names = [...moments.map((m) => m.name), ...ux.map((p) => momentOf(p, moments)).filter((n) => !moments.some((m) => m.name === n))];
  return [...new Set(names)].map((name) => {
    const moment = moments.find((m) => m.name === name) ?? { name, is: "" };
    const rows = ux.filter((p) => momentOf(p, moments) === name).map((x) => ({ ux: x, ui: looks.filter((p) => serves(p, x)) }));
    // a look for the moment itself, or for a behaviour nothing here says any more
    const ui = looks.filter((p) => p.serves!.some((s) => momentNamed(s, moments)?.name === name) && !rows.some((r) => r.ui.includes(p)));
    return { moment, rows, ui };
  });
}

/** What a look says it carries that nothing here keeps: no moment by that name, and no behaviour on that topic. */
export function unkept(p: Pref, prefs: Pref[], moments = loadMoments()): string[] {
  const ux = prefs.filter(isSide("ux", moments));
  return (p.serves ?? []).filter((s) => !momentNamed(s, moments) && !ux.some((x) => x.id === s || x.topic === s));
}

/** Moments nothing is settled for, behaviours with no look of their own yet, and looks for a behaviour nothing keeps. */
export const uxGaps = (map: MomentTaste[], prefs: Pref[] = []) => ({
  adrift: prefs.flatMap((p) => unkept(p, prefs).map((to) => ({ ui: p, to }))),
  moments: map.filter((m) => !m.rows.length && !m.ui.length).map((m) => m.moment),
  unshown: map.flatMap((m) => m.rows.filter((r) => !r.ui.length).map((r) => r.ux)),
});

/** A look another project or type has for a behaviour, and whose it is. */
export type Elsewhere = { of: string; ui: Pref };

/** `gusteau map`: behaviour to look, as a reader wants it. `elsewhere`: looks kept in other projects, by behaviour id. */
export function formatMap(map: MomentTaste[], opts: { gaps?: boolean; prefs?: Pref[]; elsewhere?: Record<string, Elsewhere[]> } = {}): string {
  const at = (p: Pref) => (p.scope === "global" ? "" : ` (${p.scope === "type" ? p.type : p.scope})`);
  const others = (p: Pref) => (opts.elsewhere?.[p.id] ?? []).map((e) => `      → none kept here; ${e.of}: ${e.ui.says}  [${e.ui.id}]`);
  const out: string[] = [];
  const gaps = uxGaps(map, opts.prefs);
  if (!opts.gaps)
    for (const m of map.filter((m) => m.rows.length || m.ui.length)) {
      out.push(`${m.moment.name}: ${m.moment.is}`);
      for (const r of m.rows) {
        out.push(`  ${r.ux.id}  ${r.ux.says}${at(r.ux)}`);
        out.push(...(r.ui.length ? r.ui.map((p) => `      → ${p.says}${at(p)}  [${p.id}]`) : others(r.ux).length ? others(r.ux) : ["      → no look kept for it yet"]));
      }
      for (const p of m.ui) out.push(`  → ${p.says}${at(p)}  [${p.id}]`);
      out.push("");
    }
  else if (gaps.unshown.length) out.push("behaviours with no look kept for them:", ...gaps.unshown.flatMap((p) => [`  ${p.id}  ${p.says}${at(p)}`, ...others(p)]), "");
  if (gaps.adrift.length) out.push("looks for a behaviour nothing keeps (learn it with --side ux --topic, or put the look right with gusteau edit --serves):", ...gaps.adrift.map((g) => `  ${g.ui.id}  ${g.ui.says}${at(g.ui)}  for ${g.to}`), "");
  if (gaps.moments.length) out.push(`nothing settled for: ${gaps.moments.map((m) => m.name).join(", ")}  (gusteau moments <name>: what each has to answer, and the usual UI)`);
  return out.join("\n").trimEnd();
}

/** The map for a program: the moments that hold something, and what is missing. */
export function mapJson(map: MomentTaste[], prefs: Pref[], elsewhere: Record<string, Elsewhere[]> = {}): string {
  const gaps = uxGaps(map, prefs);
  return JSON.stringify({ moments: map.filter((m) => m.rows.length || m.ui.length), gaps: { moments: gaps.moments.map((m) => m.name), unshown: gaps.unshown.map((p) => p.id), adrift: gaps.adrift.map((g) => ({ id: g.ui.id, serves: g.to })) }, elsewhere: Object.fromEntries(Object.entries(elsewhere).map(([id, es]) => [id, es.map((e) => ({ of: e.of, id: e.ui.id, says: e.ui.says }))])) }, null, 2);
}

/** A moment, whole: what it is, what a design has to answer there, and the UI that usually carries it. */
export const formatMoment = (m: Moment): string =>
  [`${m.name}: ${m.is}`, ...(m.asks?.length ? ["", "a design has to answer:", ...m.asks.map((x) => `  - ${x}`)] : []), ...(m.usual?.length ? ["", "the UI that usually carries it, where the user's own taste says nothing:", ...m.usual.map((x) => `  - ${x}`)] : [])].join("\n");
