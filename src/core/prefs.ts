import { join } from "node:path";
import { appliesTo, loadKind, type Kind } from "./kind";
import { knownProjects, platformOf, platformRoots, productRoot, projectName, register, reviewPath } from "./project";
import { addRejection, type Rejection } from "./rejections";
import { globalHome, projectDir, readJson, readText, readYaml, shortId, writeYaml } from "./store";

export type Strength = "hard" | "strong" | "lean";
/** Global taste is the user's everywhere; project taste is this product's, on every platform; platform taste is one platform's. */
export type Scope = "global" | "project" | "platform";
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
};

/** Where a scope keeps its prefs. Outside a platform, platform taste is the project's. */
const path = (scope: Scope, root?: string) =>
  scope === "global" ? join(globalHome(), "prefs.yaml")
  : scope === "platform" && platformOf(root) ? join(projectDir(root), "prefs.yaml")
  : join(projectDir(productRoot(root)), "prefs.yaml");
/** The scopes a folder has, narrowest first. */
const scopesOf = (root?: string): Scope[] => (platformOf(root) ? ["platform", "project", "global"] : ["project", "global"]);
const WIDTH: Record<Scope, number> = { platform: 0, project: 1, global: 2 };
export const loadPrefs = (scope: Scope, root?: string) => readYaml<Pref[]>(path(scope, root), []);
const savePrefs = (scope: Scope, prefs: Pref[], root?: string) => writeYaml(path(scope, root), prefs);

/** Write a pref as given. `observe` is the learning path; this is the plain record. */
export function addPref(p: Omit<Pref, "id"> & { id?: string }, root?: string): Pref {
  const pref = { ...p, id: p.id ?? shortId("p", p.scope + p.says) } as Pref;
  const all = loadPrefs(pref.scope, root).filter((x) => x.id !== pref.id);
  savePrefs(pref.scope, [...all, pref], root);
  if (pref.scope !== "global") register(root);
  return pref;
}

const RANK: Record<Strength, number> = { hard: 3, strong: 2, lean: 1 };
export const isActive = (p: Pref) => (p.status ?? "active") === "active";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const keyOf = (p: Pick<Pref, "topic" | "says">) => (p.topic ? "topic:" + p.topic.toLowerCase().trim() : "says:" + norm(p.says));
const same = (a: Pick<Pref, "topic" | "says">, b: Pick<Pref, "topic" | "says">) => keyOf(a) === keyOf(b) || norm(a.says) === norm(b.says);

/** How far the evidence backs a pref: one for each time, less one each time against. A pref with no evidence was stated once. */
export const support = (p: Pref) => (p.evidence?.length ? p.evidence.reduce((n, e) => n + (e.against ? -1 : 1), 0) : 1);

/** Words that mark a strong feeling, in the user's own quotes. */
const STRONG = /\b(hate|never|always|must|horrend|sucks|no reason|at all|love)\b/i;
/** Words that make a taste the user's everywhere, not this project's. */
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
 * Task > platform > project > global, except that a hard entry can only be overridden by another hard one.
 * Inactive prefs, prefs for other kinds of project, and narrower prefs a wider one already says drop out.
 */
export function effectivePrefs(root?: string, kind: Kind = loadKind(root)): { global: Pref[]; project: Pref[]; platform: Pref[] } {
  const live = (scope: Scope) => loadPrefs(scope, root).filter(isActive).filter((p) => appliesTo(p, kind));
  const platform = platformOf(root) ? live("platform") : [];
  const project = live("project");
  const kept = (wider: Pref[], narrower: Pref[]) => wider.filter((w) => {
    const over = narrower.find((p) => p.overrides === w.id);
    return !over || (w.strength === "hard" && RANK[over.strength] < RANK.hard);
  });
  const global = kept(live("global"), [...platform, ...project]);
  const shared = kept(project, platform);
  const fresh = (own: Pref[], wider: Pref[]) => own.filter((p) => p.overrides || !wider.some((w) => same(w, p)));
  return { global, project: fresh(shared, global), platform: fresh(platform, [...global, ...shared]) };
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
};
export type Learned = { pref: Pref; similar: Pref[]; conflicts: Pref[]; superseded?: Pref; promoted: Pref[]; demoted: Pref[]; shared: Pref[] };

const today = () => new Date().toISOString().slice(0, 10);
const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;

function find(id: string, root?: string) {
  for (const scope of scopesOf(root)) {
    const all = loadPrefs(scope, root);
    const i = all.findIndex((p) => p.id === id);
    if (i >= 0) return { all, pref: all[i]!, scope };
  }
  return null;
}

/** Change a kept pref by id, wherever it is kept. */
function update(id: string, root: string | undefined, change: (p: Pref) => void): Pref {
  const hit = find(id, root);
  if (!hit) throw new Error(`no pref ${id}`);
  change(hit.pref);
  savePrefs(hit.scope, hit.all, root);
  return hit.pref;
}

const STOP = new Set("with that this from have what when where which there their them they into than then just like only should would could been being make made also more less very".split(" "));
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 3 && !STOP.has(w)));
function overlap(a: string, b: string) {
  const [A, B] = [words(a), words(b)];
  return [...A].filter((w) => B.has(w)).length / Math.max(1, Math.min(A.size, B.size));
}

/** Kept prefs that look like this one: the same topic, or most of the same words. */
export function similarPrefs(p: Pick<Pref, "says" | "topic"> & { id?: string }, root?: string): Pref[] {
  return scopesOf(root).flatMap((sc) => loadPrefs(sc, root))
    .filter((x) => isActive(x) && x.id !== p.id && ((p.topic && x.topic === p.topic) || overlap(x.says, p.says) >= 0.5))
    .slice(0, 5);
}

/**
 * Active prefs in the same scope a new one likely contradicts: the same topic, or the same subject (two or more
 * content words in common, a fifth of the shorter one's). Those are the ones a change of mind should have named with `replaces`.
 */
export function conflictingPrefs(p: Pick<Pref, "says" | "topic" | "scope"> & { id?: string }, root?: string): Pref[] {
  const stems = (s: string) => new Set([...words(s)].map((w) => w.replace(/s$/, "")));
  const mine = stems(p.says);
  const shared = (x: Pref) => [...stems(x.says)].filter((w) => mine.has(w)).length;
  return loadPrefs(p.scope, root).filter((x) => isActive(x) && x.id !== p.id && x.overrides !== p.id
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

/** Record what the user showed of their taste, as it comes in, and promote or demote what the evidence across projects now says. */
export function observe(o: Observation, root = process.cwd()): Learned {
  register(root);
  const ev: Evidence = defined({ project: projectName(root), platform: platformOf(root), item: o.item, level: o.level, quote: o.quote, verdict: o.verdict, at: today() });
  let pref: Pref, superseded: Pref | undefined;

  if (!o.says) {
    const id = o.supports ?? o.against ?? (() => { throw new Error("say what the taste is (says), or which pref this supports or goes against"); })();
    pref = update(id, root, (p) => {
      withEvidence(p, o.against ? { ...ev, against: true } : ev);
      // turned down in the project it came from: it no longer holds there
      if (o.against && p.scope !== "global" && support(p) <= 0) p.status = "superseded";
    });
  } else {
    const scope: Scope = o.scope ?? (GENERAL.test(`${o.quote ?? ""} ${o.says}`) ? "global" : platformOf(root) ? "platform" : "project");
    const old = o.replaces ? find(o.replaces, root)?.pref : undefined;
    const all = loadPrefs(scope, root);
    let p = all.find((x) => isActive(x) && x.id !== o.replaces && same(x, { topic: o.topic, says: o.says! }));
    if (p) {
      withEvidence(p, ev);
      p.why ??= o.why; p.instead ??= o.instead; p.topic ??= o.topic;
    } else {
      p = defined({ id: shortId("p", scope + o.says), says: o.says, why: o.why, instead: o.instead, scope, strength: "lean" as Strength, tags: o.tags, kinds: o.kinds, topic: o.topic, source: o.source ?? "review", evidence: [ev] }) as Pref;
      restrength(p);
      all.splice(0, all.length, ...all.filter((x) => x.id !== p!.id), p);
    }
    if (o.strength && RANK[o.strength] > RANK[p.strength]) p.strength = o.strength;
    // wider taste this place goes against: an exception here, and evidence against it where it is kept
    const exception = !!old && WIDTH[old.scope] > WIDTH[scope];
    if (exception) p.overrides = old!.id;
    savePrefs(scope, all, root);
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

// ── project and global ────────────────────────────────────────────────────────

type Group = { key: string; says: string; prefs: Pref[]; projects: string[]; against: string[] };

/** A product's own taste: what it keeps for every platform, and each platform's. */
const productPrefs = (root: string) => [loadPrefs("project", root), ...platformRoots(root).map((p) => loadPrefs("platform", p.root))].flat();

/** Group prefs by what they are about, across places: who holds each, and who turned it down. */
function grouped(places: { id: string; prefs: Pref[] }[]): Group[] {
  const out = new Map<string, Group>();
  for (const place of places)
    for (const p of place.prefs) {
      if (p.overrides) continue;
      const key = keyOf(p);
      const g = out.get(key) ?? { key, says: p.says, prefs: [], projects: [], against: [] };
      if (isActive(p) && support(p) > 0) { g.prefs.push(p); if (!g.projects.includes(place.id)) g.projects.push(place.id); }
      else if (!g.against.includes(place.id)) g.against.push(place.id);
      out.set(key, g);
    }
  // a place that refined a pref (superseded "text 13" with "text 12") still holds the topic
  for (const g of out.values()) g.against = g.against.filter((r) => !g.projects.includes(r));
  return [...out.values()];
}

/** Every known product's taste, grouped; a product's platforms count as the product. */
const groups = () => grouped(knownProjects().map((k) => ({ id: k.root, prefs: productPrefs(k.root) })));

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
    const p = { ...fromGroup(g, (id) => id), id: shortId("p", "project" + g.prefs[0]!.says), scope: "project" as Scope };
    own.push(p);
    shared.push(p);
  }
  if (shared.length) savePrefs("project", own, product);
  return shared;
}

const nameOf = (root: string) => knownProjects().find((k) => k.root === root)?.name ?? root;

function fromGroup(g: Group, name: (id: string) => string = nameOf): Pref {
  const best = g.prefs.reduce((a, b) => (support(b) > support(a) || (support(b) === support(a) && RANK[b.strength] > RANK[a.strength]) ? b : a));
  const p: Pref = defined({
    // the reason and alternative of the statement used, not another project's: they may not fit it
    id: shortId("p", "global" + best.says), says: best.says, why: best.why, instead: best.instead,
    scope: "global" as Scope, strength: g.prefs.reduce((s, x) => (RANK[x.strength] > RANK[s] ? x.strength : s), "lean" as Strength),
    topic: best.topic, tags: best.tags, source: "promoted" as const, from: g.projects.map(name),
    evidence: g.prefs.flatMap((x) => x.evidence?.length ? x.evidence : [{ project: "", at: "", quote: x.says }]),
  });
  restrength(p);
  return p;
}

/**
 * Taste two or more projects agree on, and none went against, becomes global; global taste that two or more
 * projects went against is demoted. A demoted pref stays down until `promote` brings it back.
 */
export function autoPromote(): { promoted: Pref[]; demoted: Pref[] } {
  const global = loadPrefs("global");
  const promoted: Pref[] = [], demoted: Pref[] = [];
  for (const g of groups()) {
    if (g.projects.length < 2 || g.against.length || global.some((x) => same(x, g.prefs[0]!))) continue;
    const p = fromGroup(g);
    global.push(p);
    promoted.push(p);
  }
  const known = knownProjects();
  for (const g of global.filter(isActive)) {
    const against = new Set(g.evidence?.filter((e) => e.against).map((e) => e.project));
    for (const k of known) if (productPrefs(k.root).some((p) => isActive(p) && p.overrides === g.id)) against.add(k.name);
    if (against.size >= 2) { g.status = "demoted"; demoted.push(g); }
  }
  if (promoted.length || demoted.length) savePrefs("global", global);
  return { promoted, demoted };
}

/** Taste held in two or more projects that isn't global: what a project went against, or what was demoted, holds it back. */
export function globalCandidates(): { says: string; prefs: Pref[]; projects: string[] }[] {
  const global = loadPrefs("global").filter(isActive);
  return groups()
    .filter((g) => g.projects.length >= 2 && !global.some((x) => same(x, g.prefs[0]!)))
    .map((g) => ({ says: g.says, prefs: g.prefs, projects: g.projects.map(nameOf) }));
}

/** Make taste global by hand: a candidate by id or words, or a demoted pref brought back. */
export function promote(says: string): Pref | null {
  const global = loadPrefs("global");
  const down = global.find((g) => !isActive(g) && (g.id === says || norm(g.says) === norm(says)));
  if (down) { down.status = "active"; down.evidence = down.evidence?.filter((e) => !e.against); savePrefs("global", global); return down; }
  const g = groups().find((x) => x.projects.length >= 2 && (norm(x.says) === norm(says) || x.prefs.some((p) => p.id === says)));
  if (!g) return null;
  const p = fromGroup(g);
  savePrefs("global", [...global.filter((x) => !same(x, p)), p]);
  return p;
}

/** Take a pref out of global taste; the projects keep theirs. */
export function demote(id: string): Pref | null {
  const global = loadPrefs("global");
  const g = global.find((x) => x.id === id || norm(x.says) === norm(id));
  if (!g) return null;
  g.status = "demoted";
  savePrefs("global", global);
  return g;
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
