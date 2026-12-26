import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { appliesTo, loadKind, type Kind } from "./kind";
import { knownProjects, platformOf, platformRoots, productRoot, projectName, register, reviewPath } from "./project";
import { addRejection, type Rejection } from "./rejections";
import { globalHome, projectDir, readJson, readText, readYaml, shortId, slugify, writeYaml } from "./store";
import { typeDir, typeOf } from "./types";
import { loadMoments, momentNamed } from "./moments";
import { sideOf, SIDES, type Elsewhere, type MomentTaste, type Side } from "./ux";

export type Strength = "hard" | "strong" | "lean";
/**
 * Global taste is the user's everywhere; type taste is theirs for everything of one type (every website, every
 * harness); project taste is this product's, on every platform; platform taste is one platform's.
 */
export type Scope = "global" | "type" | "project" | "platform";
export const SCOPES: Scope[] = ["platform", "project", "type", "global"];
/** A pref the user changed their mind about is kept, out of the brief: superseded by a newer one, or demoted from global taste. */
export type Status = "active" | "superseded" | "demoted";

/** One time the user showed this taste: their words on a sheet item, a verdict, a decision. `against` when they went the other way. */
export type Evidence = { project: string; platform?: string; item?: string; level?: string; quote?: string; verdict?: string; at: string; against?: boolean };

export type Pref = {
  id: string; says: string; why?: string; instead?: string;
  scope: Scope; strength: Strength; tags?: string[];
  source?: "review" | "decision" | "manual" | "promoted"; overrides?: string; kinds?: Kind[];
  /** A short shared name for what it is about (`buttons.ghost`, `motion.no-snap`), so the same taste is found across projects. */
  topic?: string;
  evidence?: Evidence[];
  status?: Status; replacedBy?: string;
  /** The projects (or, for product taste, the platforms) whose agreement promoted it. */
  from?: string[];
  /** For type taste: the type it is for. */
  type?: string;
  /** Where it is done right: files or sheet items to look at, as `project:path` or a path in this project. */
  see?: string[];
  /** What it is about: how the thing works (`ux`), how it looks (`ui`), how to work with the user (`work`). Read from the topic when left out. */
  side?: Side;
  /** For a UX pref: the moment it is about (`wait`, `fail`, `undo`…). */
  moment?: string;
  /** For a UI pref: the behaviour it carries, by the UX pref's topic, or a whole moment by its name. */
  serves?: string[];
  /** How it was worded before it was reworded (`edit`): the same taste said the old way is still this one. */
  was?: string[];
};

/** Where a scope keeps its prefs. Outside a platform, platform taste is the project's. Type taste needs a type: the one named, else the folder's. */
const path = (scope: Scope, root?: string, type?: string): string | null =>
  scope === "global" ? join(globalHome(), "prefs.yaml")
  : scope === "type" ? ((type ??= typeOf(root)) ? join(typeDir(type!), "prefs.yaml") : null)
  : scope === "platform" && platformOf(root) ? join(projectDir(root), "prefs.yaml")
  : join(projectDir(productRoot(root)), "prefs.yaml");
/** The scopes a folder has, narrowest first. */
const scopesOf = (root?: string): Scope[] => [...(platformOf(root) ? ["platform" as Scope] : []), "project", ...(typeOf(root) ? ["type" as Scope] : []), "global"];
const WIDTH: Record<Scope, number> = { platform: 0, project: 1, type: 2, global: 3 };
export function loadPrefs(scope: Scope, root?: string, type?: string): Pref[] {
  const f = path(scope, root, type);
  return f ? readYaml<Pref[]>(f, []) : [];
}
function savePrefs(scope: Scope, prefs: Pref[], root?: string, type?: string) {
  const f = path(scope, root, type);
  if (!f) throw new Error("type taste needs a type: say what this project is (gusteau type set <name>), or pass --type");
  writeYaml(f, prefs);
}
/** Every type that has taste kept. */
export const tastedTypes = (): string[] => {
  const dir = join(globalHome(), "types");
  return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
};

/** Write a pref as given. `observe` is the learning path; this is the plain record. */
export function addPref(p: Omit<Pref, "id"> & { id?: string }, root?: string): Pref {
  const pref = { ...p, id: p.id ?? shortId("p", p.scope + (p.type ?? "") + p.says) } as Pref;
  if (pref.scope === "type") pref.type = slugify(pref.type ?? typeOf(root) ?? "");
  const all = loadPrefs(pref.scope, root, pref.type).filter((x) => x.id !== pref.id);
  savePrefs(pref.scope, [...all, pref], root, pref.type);
  if (pref.scope === "project" || pref.scope === "platform") register(root);
  return pref;
}

const RANK: Record<Strength, number> = { hard: 3, strong: 2, lean: 1 };
export const isActive = (p: Pref) => (p.status ?? "active") === "active";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const keyOf = (p: Pick<Pref, "topic" | "says">) => (p.topic ? "topic:" + p.topic.toLowerCase().trim() : "says:" + norm(p.says));
type Said = Pick<Pref, "topic" | "says"> & { was?: string[] };
const same = (a: Said, b: Said) =>
  keyOf(a) === keyOf(b) || norm(a.says) === norm(b.says) || !!a.was?.some((w) => norm(w) === norm(b.says)) || !!b.was?.some((w) => norm(w) === norm(a.says));

/** How far the evidence backs a pref: one for each time, less one each time against. A pref with no evidence was stated once. */
export const support = (p: Pref) => (p.evidence?.length ? p.evidence.reduce((n, e) => n + (e.against ? -1 : 1), 0) : 1);

/** Words that mark a strong feeling, in the user's own quotes. */
const STRONG = /\b(hate|never|always|must|horrend|sucks|no reason|at all|love)\b/i;
/** Words that make a taste the user's everywhere, not this project's. Looked for in what they said; in the wording only when no quote was kept. */
const GENERAL = /\b(in general|every project|all projects|all my projects|everywhere|any project|from now on)\b/i;

/** Strength follows the evidence: said twice (or strongly) is strong, four times is hard. Going against it brings it back down. */
function restrength(p: Pref) {
  const n = support(p);
  const quotes = (p.evidence ?? []).filter((e) => !e.against).map((e) => e.quote ?? "").join(" ");
  const derived: Strength = n >= 4 ? "hard" : n >= 2 || STRONG.test(quotes) ? "strong" : "lean";
  p.strength = p.evidence?.some((e) => e.against) || RANK[derived] > RANK[p.strength] ? derived : p.strength;
}

/** Add evidence; a pref from before evidence was kept counts its first statement as one. */
function withEvidence(p: Pref, e: Evidence) {
  p.evidence = [...(p.evidence?.length ? p.evidence : [{ project: p.scope === "global" ? "global" : e.project, at: "", quote: p.says }]), e];
  restrength(p);
}

/**
 * Task > platform > project > type > global, except that a hard entry can only be overridden by another hard one.
 * Inactive prefs, prefs for other kinds of project, and narrower prefs a wider one already says drop out.
 */
export function effectivePrefs(root?: string, kind: Kind = loadKind(root)): { global: Pref[]; type: Pref[]; project: Pref[]; platform: Pref[] } {
  const live = (scope: Scope) => loadPrefs(scope, root).filter(isActive).filter((p) => appliesTo(p, kind));
  const platform = platformOf(root) ? live("platform") : [];
  const project = live("project");
  const type = live("type");
  const kept = (wider: Pref[], narrower: Pref[]) => wider.filter((w) => {
    const over = narrower.find((p) => p.overrides === w.id);
    return !over || (w.strength === "hard" && RANK[over.strength] < RANK.hard);
  });
  const global = kept(live("global"), [...platform, ...project, ...type]);
  const ofType = kept(type, [...platform, ...project]);
  const shared = kept(project, platform);
  const fresh = (own: Pref[], wider: Pref[]) => own.filter((p) => p.overrides || !wider.some((w) => same(w, p)));
  const t = fresh(ofType, global), pr = fresh(shared, [...global, ...t]);
  return { global, type: t, project: pr, platform: fresh(platform, [...global, ...t, ...pr]) };
}

// ── learning ──────────────────────────────────────────────────────────────────

/**
 * What the agent read in the user's words. `says` is the taste in their words; `quote` what they said and
 * `item` where. `supports` adds evidence to a pref already kept, `against` records the user going the other
 * way on one, and `replaces` records a change of mind: the new pref takes the old one's place.
 */
export type Observation = {
  says?: string; why?: string; instead?: string; topic?: string; tags?: string[]; kinds?: Kind[];
  quote?: string; item?: string; level?: string; verdict?: string;
  scope?: Scope; strength?: Strength; source?: Pref["source"];
  supports?: string; against?: string; replaces?: string;
  /** For `scope: "type"`: the type, when it isn't this project's. */
  type?: string;
  /** When the user said it (YYYY-MM-DD), for taste read from old conversations; today when left out. */
  at?: string;
  /** Where it is done right: files or sheet items to look at. */
  see?: string[];
  /** What it is about, the moment it belongs to, and (for a look) the behaviour it carries: see `Pref`. */
  side?: Side; moment?: string; serves?: string[];
};
export type Learned = { pref: Pref; similar: Pref[]; conflicts: Pref[]; superseded?: Pref; promoted: Pref[]; demoted: Pref[]; shared: Pref[] };

/**
 * What a look serves, written so it holds in every project: a behaviour by its topic, a moment by its name. An id
 * is turned into its pref's topic; a pref with none can't be found from another project, so it needs one first.
 */
function resolveServes(serves: string[], root?: string): string[] {
  const moments = loadMoments();
  return [...new Set(serves.map((s) => {
    const m = momentNamed(s, moments);
    if (m) return m.name;
    if (!/^p-/.test(s)) return s.toLowerCase().trim();
    const p = find(s, root)?.pref;
    if (!p) throw new Error(`no pref ${s}`);
    if (!p.topic) throw new Error(`${s} has no topic, so a look can't name it: gusteau edit ${s} --topic <area.idea>`);
    return p.topic;
  }))];
}
function momentFor(name: string): string {
  const m = momentNamed(name);
  if (!m) throw new Error(`no moment "${name}": they are ${loadMoments().map((x) => x.name).join(", ")}. Add one with gusteau moments add ${slugify(name)} --is "<what it is>"`);
  return m.name;
}
/** Side, moment and links as given, checked against each other. */
function about(o: { side?: Side; moment?: string; serves?: string[] }, root?: string): Pick<Pref, "side" | "moment" | "serves"> {
  if (o.side && !SIDES.includes(o.side)) throw new Error(`side is one of ${SIDES.join(", ")}`);
  if (o.moment && o.side && o.side !== "ux") throw new Error("a moment is for how something works (--side ux); a look names what it carries with --serves");
  if (o.serves?.length && o.side === "ux") throw new Error("a look serves a behaviour: --serves goes on the look (--side ui), naming the behaviour's topic");
  return defined({ side: o.side ?? (o.moment ? "ux" as const : o.serves?.length ? "ui" as const : undefined), moment: o.moment ? momentFor(o.moment) : undefined, serves: o.serves?.length ? resolveServes(o.serves, root) : undefined });
}

const today = () => new Date().toISOString().slice(0, 10);
const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;

function find(id: string, root?: string): { all: Pref[]; pref: Pref; scope: Scope; type?: string } | null {
  for (const scope of scopesOf(root)) {
    const all = loadPrefs(scope, root);
    const i = all.findIndex((p) => p.id === id);
    if (i >= 0) return { all, pref: all[i]!, scope, type: scope === "type" ? typeOf(root) : undefined };
  }
  // another type's taste, named by id from a project that isn't of that type
  for (const type of tastedTypes()) {
    const all = loadPrefs("type", root, type);
    const i = all.findIndex((p) => p.id === id);
    if (i >= 0) return { all, pref: all[i]!, scope: "type", type };
  }
  return null;
}

/** Change a kept pref by id, wherever it is kept. */
function update(id: string, root: string | undefined, change: (p: Pref) => void): Pref {
  const hit = find(id, root);
  if (!hit) throw new Error(`no pref ${id}`);
  change(hit.pref);
  savePrefs(hit.scope, hit.all, root, hit.type);
  return hit.pref;
}

const STOP = new Set("with that this from have what when where which there their them they into than then just like only should would could been being make made also more less very".split(" "));
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 3 && !STOP.has(w)));
function overlap(a: string, b: string) {
  const [A, B] = [words(a), words(b)];
  return [...A].filter((w) => B.has(w)).length / Math.max(1, Math.min(A.size, B.size));
}

type About = Pick<Pref, "says" | "topic" | "side" | "moment" | "serves"> & { id?: string };
/** A behaviour and the look that carries it speak of the same thing without saying the same, or going against each other. */
const linked = (a: About, b: About) => !!a.serves?.some((s) => s === b.topic || s === b.id) || !!b.serves?.some((s) => s === a.topic || s === a.id);

/** Kept prefs that look like this one: the same topic, or most of the same words. */
export function similarPrefs(p: About & { type?: string }, root?: string): Pref[] {
  return [...scopesOf(root).flatMap((sc) => loadPrefs(sc, root)), ...(p.type && p.type !== typeOf(root) ? loadPrefs("type", root, p.type) : [])]
    .filter((x) => isActive(x) && x.id !== p.id && !linked(x, p) && ((p.topic && x.topic === p.topic) || overlap(x.says, p.says) >= 0.5))
    .slice(0, 5);
}

/** Words almost any pref can hold without being about them: sharing these is not sharing a subject. */
const FILLER = new Set("thing work show nothing anything everything something else every always never only same whole user person people project screen page app one two first new real actual place moment time way open opens built come need take want without instead behind around inside under over itself own where when while already there here still ever anywhere everywhere".split(" "));

/**
 * Active prefs in the same scope a new one likely contradicts: the same topic, or the same subject (two or more
 * content words in common, a fifth of the shorter one's; filler such as "thing" or "shows" is no subject). Those are the ones a change of mind should have named with `replaces`.
 */
export function conflictingPrefs(p: About & Pick<Pref, "scope"> & { type?: string }, root?: string): Pref[] {
  const moments = loadMoments(), side = sideOf(p, moments).side;
  const stems = (s: string) => new Set([...words(s)].map((w) => w.replace(/s$/, "")).filter((w) => !FILLER.has(w)));
  const mine = stems(p.says);
  const shared = (x: Pref) => [...stems(x.says)].filter((w) => mine.has(w)).length;
  return loadPrefs(p.scope, root, p.type).filter((x) => isActive(x) && x.id !== p.id && x.overrides !== p.id && !linked(x, p) && sideOf(x, moments).side === side
    && ((p.topic && x.topic === p.topic) || (shared(x) >= 2 && shared(x) / Math.max(1, Math.min(stems(x.says).size, mine.size)) >= 0.2)))
    .sort((x, y) => shared(y) - shared(x))
    .slice(0, 5);
}

/**
 * A change of mind recorded after the fact: `old` is replaced by the newer pref `next`, both already kept.
 * Like `replaces` in `observe`: wider taste that a narrower pref goes against becomes an exception, not retired.
 */
export function replacePref(oldId: string, nextId: string, root = process.cwd()): { old: Pref; next: Pref } {
  if (oldId === nextId) throw new Error("a pref can't replace itself");
  const next = find(nextId, root)?.pref;
  if (!next) throw new Error(`no pref ${nextId}`);
  const exception = WIDTH[find(oldId, root)?.pref.scope ?? "project"] > WIDTH[next.scope];
  const old = update(oldId, root, (x) => {
    if (exception) withEvidence(x, { project: projectName(root), platform: platformOf(root), at: today(), against: true, ...(next.evidence?.at(-1)?.quote ? { quote: next.evidence.at(-1)!.quote } : {}) });
    else { x.status = "superseded"; x.replacedBy = nextId; }
  });
  if (exception) update(nextId, root, (x) => { x.overrides = oldId; });
  return { old, next: find(nextId, root)!.pref };
}

/** What `edit` can change of a kept pref. An empty string (or empty list) takes the field away. */
export type Edit = { says?: string; topic?: string; why?: string; instead?: string; strength?: Strength; see?: string[]; tags?: string[]; side?: Side; moment?: string; serves?: string[] };

function change(p: Pref, e: Edit, root?: string) {
  if (e.says !== undefined && norm(e.says) !== norm(p.says)) p.was = [...new Set([...(p.was ?? []), p.says])].filter((w) => norm(w) !== norm(e.says!));
  if (e.says !== undefined) p.says = e.says.trim();
  if (p.was && !p.was.length) delete p.was;
  for (const k of ["topic", "why", "instead"] as const) if (e[k] !== undefined) { if (e[k]!.trim()) p[k] = e[k]!.trim(); else delete p[k]; }
  for (const k of ["see", "tags"] as const) if (e[k] !== undefined) { if (e[k]!.length) p[k] = e[k]; else delete p[k]; }
  if (e.strength) p.strength = e.strength;
  // moving to another side takes what belonged to the old one with it
  const on = about({ side: e.side, moment: e.moment || undefined, serves: e.serves }, root);
  if (on.side) p.side = on.side;
  if (on.moment) p.moment = on.moment; else if (e.moment === "" || (on.side && on.side !== "ux")) delete p.moment;
  if (on.serves) p.serves = on.serves; else if (e.serves || on.side === "ux") delete p.serves;
}

/**
 * Put a kept pref right, by id, wherever it is kept: its wording, topic, reason, alternative, strength, where to
 * look. Its evidence stays. A reworded pref remembers its old wording, so the projects that said it the old way
 * still count as holding it. A topic that now matches other projects' may move it up.
 */
export function editPref(id: string, e: Edit, root = process.cwd()): { pref: Pref; promoted: Pref[]; demoted: Pref[]; shared: Pref[] } {
  if (e.says !== undefined && !e.says.trim()) throw new Error("a pref has to say something: gusteau forget <id> takes one away");
  const pref = update(id, root, (p) => change(p, e, root));
  const shared = pref.scope === "platform" ? autoShare(root) : [];
  return { pref, shared, ...autoPromote() };
}

/**
 * The same change to every pref on a topic, wherever it is kept: this project, every other, every type, global.
 * For what is true of the idea itself (its side, its moment, what it serves, a better name for the topic).
 */
export function editTopic(topic: string, e: Omit<Edit, "says" | "why" | "instead">, root = process.cwd()): { prefs: Pref[]; promoted: Pref[]; demoted: Pref[] } {
  const prefs: Pref[] = [];
  const is = (p: Pref) => p.topic?.toLowerCase() === topic.toLowerCase().trim();
  for (const [scope, at, type] of everywhere(root)) {
    const all = loadPrefs(scope, at, type), hits = all.filter(is);
    if (!hits.length) continue;
    for (const p of hits) change(p, e, root);
    savePrefs(scope, all, at, type);
    prefs.push(...hits.filter(isActive));
  }
  // looks that carried the topic under its old name follow it to the new one
  const next = e.topic?.toLowerCase().trim();
  if (next && next !== topic.toLowerCase().trim()) renameServed(topic.toLowerCase().trim(), next, root);
  if (!prefs.length) throw new Error(`no pref on the topic ${topic}`);
  return { prefs, ...autoPromote() };
}

/** Every place taste is kept, as [scope, folder, type], each file once. */
export const everywhere = (root: string): [Scope, string | undefined, string | undefined][] => ([
  ["global", undefined, undefined],
  ...tastedTypes().map((t) => ["type", undefined, t] as [Scope, undefined, string]),
  ...[...new Set([...knownProjects().map((k) => k.root), productRoot(root)])].flatMap((k) => [["project", k, undefined], ...platformRoots(k).map((p) => ["platform", p.root, undefined])] as [Scope, string, undefined][]),
] as [Scope, string | undefined, string | undefined][]).filter((x, i, all) => all.findIndex((y) => path(...y) === path(...x)) === i);

/**
 * For behaviours with no look here: the looks kept for them in the user's other projects and types, by behaviour id.
 * Not taste for this project, but how the user has had the same thing shown before.
 */
export function looksElsewhere(map: MomentTaste[], root = process.cwd()): Record<string, Elsewhere[]> {
  const bare = map.flatMap((m) => m.rows).filter((r) => !r.ui.length && r.ux.topic).map((r) => r.ux);
  const out: Record<string, Elsewhere[]> = {};
  if (!bare.length) return out;
  for (const [scope, at, type] of everywhere(root))
    for (const ui of loadPrefs(scope, at, type).filter((p) => isActive(p) && p.serves?.length))
      for (const x of bare.filter((x) => ui.serves!.includes(x.topic!))) {
        const list = (out[x.id] ??= []);
        const of = type ? `every ${type}` : at ? projectName(productRoot(at)) + (scope === "platform" ? `:${platformOf(at)}` : "") : "everywhere";
        if (!list.some((e) => e.ui.says === ui.says)) list.push({ of, ui });
      }
  return out;
}
function renameServed(from: string, to: string, root: string) {
  for (const [scope, at, type] of everywhere(root)) {
    const all = loadPrefs(scope, at, type);
    if (!all.some((p) => p.serves?.includes(from))) continue;
    for (const p of all) if (p.serves?.includes(from)) p.serves = [...new Set(p.serves.map((s) => (s === from ? to : s)))];
    savePrefs(scope, all, at, type);
  }
}

/**
 * Take a pref away for good: one recorded by mistake. What it had replaced comes back. Taste that moved up from
 * projects that still hold it would only move up again, so that one is demoted instead, or forgotten there first.
 */
export function forgetPref(id: string, root = process.cwd()): { pref: Pref; restored: Pref[] } {
  const hit = find(id, root);
  if (!hit) throw new Error(`no pref ${id}`);
  const { pref } = hit;
  if (pref.source === "promoted" && isActive(pref)) {
    const held = groups().find((g) => g.projects.length >= 2 && !g.against.length && g.prefs.some((x) => same(x, pref)));
    if (held) throw new Error(`${held.projects.map(nameOf).join(", ")} still hold ${id}, so it would move up again: gusteau demote ${id} keeps it out, or forget it in those projects first`);
  }
  savePrefs(hit.scope, hit.all.filter((p) => p.id !== id), root, hit.type);
  const restored: Pref[] = [];
  const places: [Scope, string | undefined][] = [...scopesOf(root).map((sc) => [sc, undefined] as [Scope, undefined]), ...tastedTypes().filter((t) => t !== typeOf(root)).map((t) => ["type", t] as [Scope, string])];
  for (const [scope, type] of places) {
    const all = loadPrefs(scope, root, type);
    let changed = false;
    for (const p of all) {
      if (p.replacedBy === id) { p.status = "active"; delete p.replacedBy; restored.push(p); changed = true; }
      if (p.overrides === id) { delete p.overrides; changed = true; }
    }
    if (changed) savePrefs(scope, all, root, type);
  }
  return { pref, restored };
}

/** Record what the user showed of their taste, as it comes in, and promote or demote what the evidence across projects now says. */
export function observe(o: Observation, root = process.cwd()): Learned {
  register(root);
  // what is said on a flow of the design sheet is about how it works, unless it says otherwise
  const on = about({ side: o.side ?? (o.says && !o.serves?.length && /^flows?[-/]/.test(o.item ?? "") ? "ux" : undefined), moment: o.moment, serves: o.serves }, root);
  const ev: Evidence = defined({ project: projectName(root), platform: platformOf(root), item: o.item, level: o.level, quote: o.quote, verdict: o.verdict, at: o.at ?? today() });
  let pref: Pref, superseded: Pref | undefined;

  if (!o.says) {
    const id = o.supports ?? o.against ?? (() => { throw new Error("say what the taste is (says), or which pref this supports or goes against"); })();
    pref = update(id, root, (p) => {
      withEvidence(p, o.against ? { ...ev, against: true } : ev);
      // turned down in the project it came from: it no longer holds there
      if (o.against && p.scope !== "global" && support(p) <= 0) p.status = "superseded";
    });
  } else {
    const scope: Scope = o.scope ?? (o.type ? "type" : GENERAL.test(o.quote || o.says) ? "global" : platformOf(root) ? "platform" : "project");
    const type = scope === "type" ? slugify(o.type ?? typeOf(root) ?? "") : undefined;
    if (scope === "type" && !type) throw new Error("type taste needs a type: say what this project is (gusteau type set <name>), or pass --type");
    const old = o.replaces ? find(o.replaces, root)?.pref : undefined;
    const all = loadPrefs(scope, root, type);
    let p = all.find((x) => isActive(x) && x.id !== o.replaces && same(x, { topic: o.topic, says: o.says! }));
    if (p) {
      withEvidence(p, ev);
      p.why ??= o.why; p.instead ??= o.instead; p.topic ??= o.topic;
      if (o.see?.length) p.see = [...new Set([...(p.see ?? []), ...o.see])];
      p.side ??= on.side; p.moment ??= on.moment;
      if (on.serves) p.serves = [...new Set([...(p.serves ?? []), ...on.serves])];
      for (const k of ["side", "moment"] as const) if (p[k] === undefined) delete p[k];
    } else {
      p = defined({ id: shortId("p", scope + (type ?? "") + o.says), says: o.says, why: o.why, instead: o.instead, scope, type, strength: "lean" as Strength, tags: o.tags, kinds: o.kinds, topic: o.topic, source: o.source ?? "review", see: o.see?.length ? o.see : undefined, ...on, evidence: [ev] }) as Pref;
      restrength(p);
      all.splice(0, all.length, ...all.filter((x) => x.id !== p!.id), p);
    }
    if (o.strength && RANK[o.strength] > RANK[p.strength]) p.strength = o.strength;
    // wider taste this place goes against: an exception here, and evidence against it where it is kept
    const exception = !!old && WIDTH[old.scope] > WIDTH[scope];
    if (exception) p.overrides = old!.id;
    savePrefs(scope, all, root, type);
    pref = p;
    if (old) superseded = update(old.id, root, (x) => {
      if (exception) withEvidence(x, { ...ev, against: true });
      else { x.status = "superseded"; x.replacedBy = p!.id; }
    });
  }
  const shared = autoShare(root);
  // a new statement next to active ones it may contradict, with no `replaces` to say so: point it out
  const conflicts = o.says && !o.replaces ? conflictingPrefs(pref, root) : [];
  return { pref, similar: similarPrefs(pref, root), conflicts, superseded, shared, ...autoPromote() };
}

// ── project, type and global ──────────────────────────────────────────────────

/** Taste held in several places: who holds it (and what each is), and who turned it down. */
type Group = { key: string; says: string; prefs: Pref[]; projects: string[]; types: (string | undefined)[]; against: string[] };

/** A product's own taste: what it keeps for every platform, and each platform's. */
const productPrefs = (root: string) => [loadPrefs("project", root), ...platformRoots(root).map((p) => loadPrefs("platform", p.root))].flat();

/** Group prefs by what they are about, across places: who holds each, and who turned it down. */
function grouped(places: { id: string; type?: string; prefs: Pref[] }[]): Group[] {
  const out = new Map<string, Group>();
  for (const place of places)
    for (const p of place.prefs) {
      if (p.overrides) continue;
      const key = keyOf(p);
      const g = out.get(key) ?? { key, says: p.says, prefs: [], projects: [], types: [], against: [] };
      if (isActive(p) && support(p) > 0) {
        g.prefs.push(p);
        if (!g.projects.includes(place.id)) g.projects.push(place.id);
        if (!g.types.includes(place.type)) g.types.push(place.type);
      } else if (!g.against.includes(place.id)) g.against.push(place.id);
      out.set(key, g);
    }
  // a place that refined a pref (superseded "text 13" with "text 12") still holds the topic
  for (const g of out.values()) g.against = g.against.filter((r) => !g.projects.includes(r));
  return [...out.values()];
}

/**
 * Every known product's taste, grouped. A product's platforms count as the product; taste kept on a platform
 * with a type of its own (a product's website beside its app) counts for that type.
 */
function groups(): Group[] {
  const places = knownProjects().flatMap((k) => {
    const of = typeOf(k.root);
    return [
      { id: k.root, type: of, prefs: loadPrefs("project", k.root) },
      ...platformRoots(k.root).map((p) => ({ id: k.root, type: typeOf(p.root) ?? of, prefs: loadPrefs("platform", p.root) })),
    ];
  });
  return grouped(places);
}

/**
 * Taste two or more of a product's platforms agree on, and none went against, becomes the product's, for every
 * platform: what the user says of the website and of the app alike is how the product looks.
 */
export function autoShare(root = process.cwd()): Pref[] {
  const product = productRoot(root);
  const platforms = platformRoots(product);
  if (platforms.length < 2) return [];
  const own = loadPrefs("project", product);
  const shared: Pref[] = [];
  for (const g of grouped(platforms.map((p) => ({ id: p.name, prefs: loadPrefs("platform", p.root) })))) {
    if (g.projects.length < 2 || g.against.length || own.some((x) => same(x, g.prefs[0]!))) continue;
    const p = { ...fromGroup(g, "project", (id) => id), id: shortId("p", "project" + g.prefs[0]!.says) };
    own.push(p);
    shared.push(p);
  }
  if (shared.length) savePrefs("project", own, product);
  return shared;
}

/** What any of a group's looks carry. */
const servesOf = (g: Group) => { const all = [...new Set(g.prefs.flatMap((p) => p.serves ?? []))]; return all.length ? all : undefined; };
const nameOf = (root: string) => knownProjects().find((k) => k.root === root)?.name ?? root;

function fromGroup(g: Group, scope: Scope = "global", name: (id: string) => string = nameOf, type?: string): Pref {
  const best = g.prefs.reduce((a, b) => (support(b) > support(a) || (support(b) === support(a) && RANK[b.strength] > RANK[a.strength]) ? b : a));
  const p: Pref = defined({
    // the reason and alternative of the statement used, not another project's: they may not fit it
    id: shortId("p", scope + (type ?? "") + best.says), says: best.says, why: best.why, instead: best.instead,
    scope, type, strength: g.prefs.reduce((s, x) => (RANK[x.strength] > RANK[s] ? x.strength : s), "lean" as Strength),
    topic: best.topic, tags: best.tags, see: best.see, side: best.side ?? g.prefs.find((x) => x.side)?.side, moment: best.moment ?? g.prefs.find((x) => x.moment)?.moment,
    serves: servesOf(g), source: "promoted" as const, from: g.projects.map(name),
    evidence: g.prefs.flatMap((x) => x.evidence?.length ? x.evidence : [{ project: "", at: "", quote: x.says }]),
  });
  restrength(p);
  return p;
}

/**
 * Taste that moved up keeps up with the projects that hold it: what they have said since is its evidence too,
 * and its strength follows. Only for taste promotion made; one the user stated at that level is theirs as stated.
 */
function keepUp(p: Pref, g: Group): boolean {
  if (p.source !== "promoted" || !isActive(p)) return false;
  const key = (e: Evidence) => [e.project, e.platform, e.item, e.quote, e.at, e.against].join("\u0000");
  const have = new Set((p.evidence ?? []).map(key));
  const fresh = g.prefs.flatMap((x) => x.evidence ?? []).filter((e) => !have.has(key(e)));
  const from = [...new Set([...(p.from ?? []), ...g.projects.map(nameOf)])];
  const serves = [...new Set([...(p.serves ?? []), ...(servesOf(g) ?? [])])];
  if (!fresh.length && from.length === (p.from ?? []).length && serves.length === (p.serves ?? []).length) return false;
  if (serves.length) p.serves = serves;
  p.evidence = [...(p.evidence ?? []), ...fresh];
  p.from = from;
  restrength(p);
  return true;
}

/** Where taste two or more projects agree on belongs: with their type when they are all of one type, else with everything. */
const homeOf = (g: Group): { scope: "type"; type: string } | { scope: "global" } =>
  g.types.length === 1 && g.types[0] ? { scope: "type", type: g.types[0] } : { scope: "global" };

/**
 * Taste two or more projects agree on, and none went against, moves up: to their type when they are all of one
 * type (two harnesses agreeing says how harnesses look, not how everything looks), else to global. Taste two or
 * more types hold is global. Global or type taste that two or more projects went against is demoted, and stays
 * down until `promote` brings it back.
 */
export function autoPromote(): { promoted: Pref[]; demoted: Pref[] } {
  const global = loadPrefs("global");
  const byType = new Map<string, Pref[]>(tastedTypes().map((t) => [t, loadPrefs("type", undefined, t)]));
  const touched = new Set<string>();
  const promoted: Pref[] = [], demoted: Pref[] = [];
  let globalChanged = false;
  const toGlobal = (g: Group, name?: (id: string) => string) => {
    const p = fromGroup(g, "global", name);
    global.push(p); promoted.push(p); globalChanged = true;
  };
  for (const g of groups()) {
    if (g.projects.length < 2 || g.against.length) continue;
    const up = global.find((x) => same(x, g.prefs[0]!));
    if (up) { if (keepUp(up, g)) globalChanged = true; continue; }
    const home = homeOf(g);
    if (home.scope === "global") { toGlobal(g); continue; }
    const kept = byType.get(home.type) ?? [];
    const there = kept.find((x) => same(x, g.prefs[0]!));
    if (there) { if (keepUp(there, g)) touched.add(home.type); continue; }
    const p = fromGroup(g, "type", nameOf, home.type);
    byType.set(home.type, [...kept, p]); touched.add(home.type); promoted.push(p);
  }
  // what two or more types hold is the user's everywhere
  for (const g of grouped([...byType].map(([type, prefs]) => ({ id: type, type, prefs }))))
    if (g.projects.length >= 2 && !g.against.length && !global.some((x) => same(x, g.prefs[0]!))) toGlobal(g, (t) => `every ${t}`);
  const known = knownProjects();
  const settle = (list: Pref[]) => {
    let changed = false;
    for (const g of list.filter(isActive)) {
      const against = new Set(g.evidence?.filter((e) => e.against).map((e) => e.project));
      for (const k of known) if (productPrefs(k.root).some((p) => isActive(p) && p.overrides === g.id)) against.add(k.name);
      if (against.size >= 2) { g.status = "demoted"; demoted.push(g); changed = true; }
    }
    return changed;
  };
  if (settle(global)) globalChanged = true;
  for (const [type, prefs] of byType) if (settle(prefs)) touched.add(type);
  if (globalChanged) savePrefs("global", global);
  for (const type of touched) savePrefs("type", byType.get(type)!, undefined, type);
  return { promoted, demoted };
}

/** Taste held in two or more projects that hasn't moved up: what a project went against, or what was demoted, holds it back. */
export function globalCandidates(): { says: string; prefs: Pref[]; projects: string[] }[] {
  const global = loadPrefs("global").filter(isActive);
  return groups()
    .filter((g) => g.projects.length >= 2 && !global.some((x) => same(x, g.prefs[0]!)))
    .filter((g) => { const h = homeOf(g); return h.scope === "global" || !loadPrefs("type", undefined, h.type).filter(isActive).some((x) => same(x, g.prefs[0]!)); })
    .map((g) => ({ says: g.says, prefs: g.prefs, projects: g.projects.map(nameOf) }));
}

/** Make taste global by hand: a candidate by id or words, a type's taste, or a demoted pref brought back. */
export function promote(says: string): Pref | null {
  const global = loadPrefs("global");
  const is = (g: Pref) => g.id === says || norm(g.says) === norm(says);
  const down = global.find((g) => !isActive(g) && is(g));
  if (down) { down.status = "active"; down.evidence = down.evidence?.filter((e) => !e.against); savePrefs("global", global); return down; }
  for (const type of tastedTypes()) {
    const all = loadPrefs("type", undefined, type);
    const t = all.find(is);
    if (!t) continue;
    // a demoted type pref comes back; an active one becomes the user's everywhere
    if (!isActive(t)) { t.status = "active"; t.evidence = t.evidence?.filter((e) => !e.against); savePrefs("type", all, undefined, type); return t; }
    const { type: _, ...rest } = t;
    const p: Pref = { ...rest, id: shortId("p", "global" + t.says), scope: "global", source: "promoted", from: [`every ${type}`] };
    savePrefs("global", [...global.filter((x) => !same(x, p)), p]);
    return p;
  }
  const g = groups().find((x) => x.projects.length >= 2 && (norm(x.says) === norm(says) || x.prefs.some((p) => p.id === says)));
  if (!g) return null;
  const p = fromGroup(g);
  savePrefs("global", [...global.filter((x) => !same(x, p)), p]);
  return p;
}

/** Take a pref out of global taste, or out of a type's; the projects keep theirs. */
export function demote(id: string): Pref | null {
  const is = (x: Pref) => x.id === id || norm(x.says) === norm(id);
  const global = loadPrefs("global");
  const g = global.find(is);
  if (g) { g.status = "demoted"; savePrefs("global", global); return g; }
  for (const type of tastedTypes()) {
    const all = loadPrefs("type", undefined, type);
    const t = all.find(is);
    if (t) { t.status = "demoted"; savePrefs("type", all, undefined, type); return t; }
  }
  return null;
}

// ── decisions ─────────────────────────────────────────────────────────────────

export type Decision = { id?: string; title: string; status: string; why?: string; instead?: string };

/** Parse DECISIONS.md: `## Title`, `Status:`, optional `Id:`, `**Why:**` and `**Instead of:**` paragraphs. */
export function parseDecisions(text: string): Decision[] {
  return text.split(/^## /m).slice(1).map((sec) => {
    const [title, ...rest] = sec.split("\n");
    const body = rest.join("\n");
    const para = (label: string) => body.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([\\s\\S]*?)(?=\\n\\s*\\n|$)`))?.[1].replace(/\s+/g, " ").trim();
    return {
      id: body.match(/^Id:\s*(\S+)/m)?.[1], title: title.trim(),
      status: body.match(/^Status:\s*(\w+)/m)?.[1] ?? "accepted", why: para("Why"), instead: para("Instead of"),
    };
  });
}

/** What the user said on review items: `{ items: { id: { verdict?, thread: [{ author, text }] } } }`. */
export function parseReview(json: any): { item: string; verdict?: string; said: string[] }[] {
  return Object.entries(json?.items ?? {}).map(([item, v]: [string, any]) => ({
    item, verdict: v.verdict, said: (v.thread ?? []).filter((m: any) => m.author === "you").map((m: any) => m.text),
  }));
}

const REJECTED = /^(reject|rejected|declined|no)$/i;

/**
 * Accepted decisions become project prefs and turned-down ones rejections; a review item marked rejected is a
 * rejection too. The notes in a review are not turned into prefs word for word: most are fixes, not taste.
 * The agent answering them records the taste in them with `observe` (`gusteau learn --item --quote`).
 */
export function learnFromProject(root?: string, files = { decisions: "DECISIONS.md" }) {
  const dir = projectDir(productRoot(root));
  const added: Pref[] = [];
  const rejected: Rejection[] = [];
  const project = projectName(root);
  for (const d of parseDecisions(readText(join(dir, files.decisions)) ?? ""))
    if (d.status === "accepted")
      added.push(addPref({ id: d.id && "p-" + d.id, says: d.title, why: d.why, instead: d.instead, scope: "project", strength: "strong", source: "decision", evidence: [defined({ project, item: d.id, verdict: "accepted", at: today() })] }, root));
    else if (REJECTED.test(d.status))
      rejected.push(addRejection({ id: d.id && "r-" + d.id, tried: d.title, said: d.why, instead: d.instead, scope: "project", source: "decision" }, root));
  for (const r of parseReview(readJson(reviewPath(root), {})))
    if (REJECTED.test(r.verdict ?? "")) rejected.push(addRejection({ tried: r.item, said: r.said.join(" / ") || undefined, scope: "project", source: "review" }, root));
  return Object.assign(added, { rejected });
}
