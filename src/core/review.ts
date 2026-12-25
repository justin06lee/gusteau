import { join } from "node:path";
import { autoPromote, isActive, loadPrefs, observe, type Pref } from "./prefs";
import { mycSheet } from "./myc";
import { platformOf, register, reviewPath } from "./project";
import { projectDir, readJson, writeJson } from "./store";

/**
 * A design sheet's review, in the file the sheet's page writes: a verdict and a thread per item.
 * `{ items: { <id>: { verdict: "approve" | "change" | "discuss" | null, thread: [{ author: "you" | "claude", text, at, images? }] } } }`
 */
export type Verdict = "approve" | "change" | "discuss";
export type Message = { author: "you" | "claude"; text: string; at: string; images?: string[] };
export type Item = { verdict?: Verdict | null; thread: Message[] };
export type Review = { items: Record<string, Item> };

export const loadReview = (root?: string) => readJson<Review>(reviewPath(root), { items: {} });

/** What the agent has already taken in: each item's verdict and how much of its thread, and the prefs each item was changed for. */
type Seen = { verdicts: Record<string, Verdict | null>; read: Record<string, number>; applied: Record<string, string[]> };
const seenPath = (root?: string) => join(projectDir(root), "review-seen.json");
const loadSeen = (root?: string) => ({ verdicts: {}, read: {}, applied: {}, ...readJson<Partial<Seen>>(seenPath(root), {}) }) as Seen;

/** Thanks, not taste: it confirms what was just done. */
const PRAISE = /^((oh|ok|okay|ooh|omg|yo|wow)[,.! ]*)?(nice|great|love|loved|perfect|fantastic|wonderful|beautiful|awesome|amazing|yes|yay|omg|looks (good|great|right|fantastic|perfect)|good|genuinely)\b/i;
const HEDGE = /\b(but|though|tho|except|however|make|should|change|less|more|instead|still|why|bug|fix|problem)\b/i;
/** A note's kind, by its words alone: thanks for the last change, or a stray fragment. Anything else is for the agent to read. */
export function noteKind(text: string): "praise" | "fragment" | undefined {
  const t = text.trim(), n = t.split(/\s+/).filter(Boolean).length;
  if (n <= 1 && t.replace(/[^\p{L}]/gu, "").length < 4) return "fragment";
  if (PRAISE.test(t) && n <= 12 && !HEDGE.test(t)) return "praise";
}

export type Note = Message & { kind?: "praise" | "fragment" };
export type InboxItem = { id: string; verdict: Verdict | null; was?: Verdict | null; notes: Note[]; applied: string[] };
/** A component that changed since the user approved it, as mycelium sees it: its own files, and what it shares or draws on. */
export type Changed = { slug: string; name: string; own: string[]; other: string[]; before?: string };
export type Inbox = { file: string; items: InboxItem[]; changed: Changed[]; confirmed: Pref[]; shared: Pref[]; promoted: Pref[]; demoted: Pref[] };

/** Prefs an item was built or changed for: those recorded from its notes, and those the agent said it applied. */
function prefsFor(item: string, applied: string[], root?: string): Pref[] {
  return [...(platformOf(root) ? loadPrefs("platform", root) : []), ...loadPrefs("project", root), ...loadPrefs("type", root), ...loadPrefs("global")].filter((p) => isActive(p) && (applied.includes(p.id) || p.evidence?.some((e) => e.item === item && !e.against)));
}

/**
 * What changed on the sheet since the agent last looked: the user's notes after Claude's last reply, and new
 * verdicts. An item turned to "Looks right", or praised, confirms the prefs it was changed for, as evidence,
 * right away. The rest is for the agent: act on it, answer it, and record the taste in it.
 */
export function inbox(root = process.cwd()): Inbox {
  const review = loadReview(root);
  const seen = loadSeen(root);
  const items: InboxItem[] = [];
  const confirmed = new Map<string, Pref>(), shared: Pref[] = [], promoted: Pref[] = [], demoted: Pref[] = [];
  const confirm = (id: string, quote: string, verdict?: string) => {
    for (const p of prefsFor(id, seen.applied[id] ?? [], root)) {
      const learned = observe({ supports: p.id, item: id, quote, verdict }, root);
      confirmed.set(learned.pref.id, learned.pref);
      shared.push(...learned.shared);
      promoted.push(...learned.promoted);
      demoted.push(...learned.demoted);
    }
  };
  for (const [id, item] of Object.entries(review.items)) {
    const thread = item.thread ?? [];
    const verdict = item.verdict ?? null;
    const was = seen.verdicts[id] ?? null;
    const lastReply = thread.map((m) => m.author).lastIndexOf("claude");
    const notes: Note[] = thread.slice(lastReply + 1).filter((m) => m.author === "you").map((m) => (noteKind(m.text) ? { ...m, kind: noteKind(m.text) } : m));
    if (verdict !== was && verdict === "approve") confirm(id, "Looks right", "approve");
    // praise not yet taken in confirms the change it answers
    const fresh = thread.slice(seen.read[id] ?? 0).filter((m) => m.author === "you" && noteKind(m.text) === "praise");
    for (const m of fresh) if (seen.applied[id]?.length) confirm(id, m.text);
    seen.verdicts[id] = verdict;
    seen.read[id] = thread.length;
    if (notes.length || (verdict !== was && verdict && verdict !== "approve")) items.push({ id, verdict, ...(verdict !== was ? { was } : {}), notes, applied: seen.applied[id] ?? [] });
  }
  writeJson(seenPath(root), seen);
  register(root);
  if (!confirmed.size) { const moved = autoPromote(); promoted.push(...moved.promoted); demoted.push(...moved.demoted); }
  // with mycelium: what changed since the user approved it, to show them both versions or keep the old one
  const changed = (mycSheet(root)?.items ?? []).filter((i) => i.changed).map((i) => ({ slug: i.slug, name: i.name, ...i.changed! }));
  return { file: reviewPath(root), items, changed, confirmed: [...confirmed.values()], shared, promoted, demoted };
}

/** One item, whole. */
export const showItem = (id: string, root?: string): Item | null => loadReview(root).items[id] ?? null;

/** Answer an item's thread as Claude; `applied` names the prefs the change was made for, so the user's approval confirms them. */
export function reply(id: string, text: string, root = process.cwd(), applied: string[] = []): Item {
  const file = reviewPath(root);
  const review = loadReview(root);
  const item = (review.items[id] ??= { thread: [] });
  item.thread.push({ author: "claude", text, at: new Date().toISOString() });
  writeJson(file, review);
  const seen = loadSeen(root);
  seen.read[id] = item.thread.length;
  if (applied.length) seen.applied[id] = [...new Set([...(seen.applied[id] ?? []), ...applied])];
  writeJson(seenPath(root), seen);
  return item;
}

/** When a note was written, in this machine's time: the file keeps UTC. */
export function localTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const clip = (s: string, n = 400) => (s.length > n ? s.slice(0, n) + "…" : s);

export function formatInbox(b: Inbox): string {
  const out: string[] = [];
  for (const i of b.items) {
    out.push(`## ${i.id}  ${i.verdict ?? "no verdict"}${"was" in i ? ` (was ${i.was ?? "none"})` : ""}${i.applied.length ? `  applied: ${i.applied.join(", ")}` : ""}`);
    for (const n of i.notes) out.push(`- ${localTime(n.at)}${n.kind ? ` [${n.kind}]` : ""} ${clip(n.text)}${n.images?.length ? `  (pictures: ${n.images.join(", ")})` : ""}`);
  }
  if (b.changed.length) {
    out.push("## changed since you approved");
    for (const c of b.changed) out.push(`- ${c.slug} "${c.name}": ${[...c.own, ...c.other.map((f) => `${f} (shared)`)].join(", ")}${c.before ? `  (approved one: ${c.before})` : ""}`);
  }
  if (!b.items.length && !b.changed.length) out.push("nothing new on the sheet");
  for (const p of b.confirmed) out.push(`confirmed ${p.id} "${p.says}" (${p.strength})`);
  for (const p of b.shared) out.push(`now taste for every platform: ${p.id} "${p.says}"`);
  for (const p of b.promoted) out.push(`now global taste: ${p.id} "${p.says}"`);
  for (const p of b.demoted) out.push(`taken out of global taste: ${p.id} "${p.says}"`);
  out.push(`review file: ${b.file}`);
  return out.join("\n");
}
