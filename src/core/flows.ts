import { extname, relative, resolve } from "node:path";
import { audit, bodyOf, callArgs, exportsOf, openingTag, stripComments, type Audit } from "./audit";
import { readText } from "./store";
import type { Failure } from "./tokens";

/**
 * How a front end works, read from its code, and how much of that its design sheet walks through. The sheet's
 * items show what each piece looks like; a **flow** shows what happens: a job done step by step, each step the real
 * pieces in the state they are in then, with what the user does and what follows. Every piece something is done
 * with (a form, a removal, something that loads) belongs in one.
 *
 * What a piece does is read from its code, so it is a reading, not proof: a flow names the piece and settles it. A
 * piece whose doing isn't worth a flow is named on a `gusteau-flow-skip: Name — why` line.
 */
export type Act = {
  name: string; file: string;
  /** The moments its code shows it has. */
  moments: string[];
  /** Moments its code leads to and says nothing of: what an agent should settle before calling it done. */
  open: string[];
  shown: boolean; skipped?: string;
};
export type Flow = { id: string; file: string; note: boolean; steps: number; moments: string[] };
export type Flows = { root: string; sheet: boolean; flows: Flow[]; acts: Act[]; missing: Act[]; stub: string[] };

const ACTS: { moment: string; re: RegExp }[] = [
  { moment: "enter", re: /<form\b|\bonSubmit\b|\bon:submit\b|@submit\b|<textarea\b|\bcontentEditable\b|\btype=["']file["']|\bonDrop\b|\b(?:TextEditor|SecureField)\s*\(|\.onSubmit\b|\.fileImporter\b/ },
  // a call that takes something away, a handler for it, or a control labelled with it; not the DOM's own removeX
  { moment: "undo", re: /\bon(?:Delete|Remove|Discard|Revoke)\b|\b(?:delete|remove|discard|destroy|revoke|trash)(?!EventListener|Item\b|Child\b|Attribute|Property\b|Listener|All\b)[A-Z]\w*\s*\(|[>"'`]\s*(?:Delete|Remove|Discard|Revoke)\b[^"'`<>{}\n]{0,24}["'`<]|\brole:\s*\.destructive\b/ },
  { moment: "wait", re: /\buse(?:Query|SWR|InfiniteQuery|Mutation)\b|\bfetch\s*\(|\baxios\b|\bis(?:Loading|Pending|Fetching)\b|<Suspense\b|\.task\s*(?:\(|\{)|\bProgressView\b|\bURLSession\b/ },
  { moment: "act", re: /\bonDragStart\b|\bdraggable\b|\bonReorder\b|\.draggable\(|\.onMove\b|\.swipeActions\b/ },
];
const SAYS = {
  fail: /\bcatch\b|\bonError\b|\bisError\b|error/i,
  undo: /confirm|undo|alertdialog|\.alert\(/i,
  empty: /\.length\b|\.isEmpty\b|empty/i,
};
const LISTS = /\.map\s*\(|\bForEach\b|\bv-for\b|\{#each\b/;

/** The moments in a piece's code, and the ones it leads to without a word about them. */
export function momentsIn(code: string): Pick<Act, "moments" | "open"> {
  const moments = ACTS.filter((a) => a.re.test(code)).map((a) => a.moment);
  const has = (m: string) => moments.includes(m);
  return {
    moments,
    open: [
      ...(has("wait") && !SAYS.fail.test(code) ? ["fail"] : []),
      ...(has("undo") && !SAYS.undo.test(code) ? ["undo"] : []),
      ...(has("wait") && LISTS.test(code) && !SAYS.empty.test(code) ? ["empty"] : []),
    ],
  };
}

const wordsOf = (s: string | undefined) => (s ?? "").split(/[\s,]+/).filter(Boolean);
/** The flows a sheet file holds, each with the text it spans: `<Flow>` in React, `data-flow` in HTML, `SheetFlow(…)` in SwiftUI. */
export function flowsIn(text: string, file: string): (Flow & { text: string })[] {
  const out: (Flow & { text: string })[] = [];
  for (const m of text.matchAll(/<Flow\b/g)) {
    const tag = openingTag(text, m.index!);
    const id = /\bid=(?:"([^"]+)"|'([^']+)'|\{\s*["'`]([^"'`]+)["'`]\s*\})/.exec(tag);
    if (!id) continue; // the helper itself, or an id made at run time
    const end = tag.endsWith("/>") ? -1 : text.indexOf("</Flow>", m.index!);
    const span = tag.endsWith("/>") ? tag : text.slice(m.index!, end < 0 ? undefined : end);
    out.push({ id: id[1] ?? id[2] ?? id[3]!, file, note: /\bnote=\S/.test(tag), steps: (span.match(/<Step\b/g) ?? []).length, moments: wordsOf(/\bmoments=["']([^"']*)["']/.exec(tag)?.[1]), text: span });
  }
  for (const m of text.matchAll(/<[a-z]+\b[^>]*\bdata-item="([^"]+)"[^>]*>/g)) {
    if (!/\bdata-flow\b/.test(m[0])) continue;
    const next = text.indexOf("data-item=", m.index! + m[0].length);
    const span = text.slice(m.index!, next < 0 ? undefined : next);
    out.push({ id: m[1]!, file, note: /\bdata-note="[^"]+"/.test(m[0]), steps: (span.match(/\bdata-does=/g) ?? []).length, moments: wordsOf(/\bdata-flow="([^"]*)"/.exec(m[0])?.[1]), text: span });
  }
  if (extname(file) === ".swift")
    for (const m of text.matchAll(/\bSheetFlow\s*\(\s*id:\s*"([^"\\]+)"/g)) {
      const call = callArgs(text, m.index! + m[0].indexOf("("));
      const rest = text.slice(m.index! + 1), next = rest.search(/\bSheet(?:Flow|Item)\s*\(|^\}/m);
      const span = text.slice(m.index!, next < 0 ? undefined : m.index! + 1 + next);
      out.push({ id: m[1]!, file, note: /\bnote:\s*"[^"]/.test(call), steps: (span.match(/\bSheetStep\s*\(/g) ?? []).length, moments: wordsOf(/\bmoments:\s*"([^"]*)"/.exec(call)?.[1]), text: span });
    }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What is done in this front end, and which of it a flow on the sheet walks through. */
export function flows(root = process.cwd(), a: Audit = audit(root)): Flows {
  root = resolve(root);
  const texts = a.sheet.map((f) => ({ file: relative(root, f), raw: readText(f) ?? "" }));
  const found = texts.flatMap((t) => flowsIn(stripComments(t.raw), t.file));
  const skips = new Map<string, string>();
  for (const t of texts)
    for (const m of t.raw.matchAll(/gusteau-flow-skip:\s*([^\n]*?)\s*(?:—|--|:)\s*([^\n*]+?)\s*(?:\*\/|-->|\}|$)/gm))
      for (const n of m[1]!.split(",")) if (n.trim()) skips.set(n.trim(), m[2]!.trim());
  const read = new Map<string, string>();
  const code = (file: string) => read.get(file) ?? (read.set(file, stripComments(readText(resolve(root, file)) ?? "")), read.get(file)!);
  const acts: Act[] = [];
  for (const p of a.pieces) {
    if (p.kind !== "component" || p.skipped) continue;
    const text = code(p.file);
    let body = /\.[jt]sx$/.test(p.file) ? bodyOf(text, p.name, exportsOf(text)) : text;
    if (p.file.endsWith(".swift")) {
      const at = text.search(new RegExp(`\\bstruct\\s+${escapeRe(p.name)}\\b`)), rest = text.slice(at + 1), next = rest.search(/^\s*struct\s/m);
      body = text.slice(at, next < 0 ? undefined : at + 1 + next);
    }
    const { moments, open } = momentsIn(body);
    if (!moments.length) continue;
    const skipped = skips.get(p.name);
    const shown = !!skipped || found.some((f) => new RegExp(`(?<![\\w.-])${escapeRe(p.name)}(?![\\w-])`).test(f.text));
    acts.push({ name: p.name, file: p.file, moments, open, shown, ...(skipped ? { skipped } : {}) });
  }
  return { root, sheet: a.sheet.length > 0, flows: found.map(({ text: _, ...f }) => f), acts, missing: acts.filter((x) => !x.shown), stub: found.filter((f) => f.steps < 2).map((f) => f.id) };
}

/** For the brief: how much of what is done here a flow walks through. */
export function flowsLine(f: Flows): string {
  const n = f.acts.length, shown = n - f.missing.length;
  if (!f.flows.length) return `${n} piece${n === 1 ? " does" : "s do"} something here (a form, a removal, something that loads), and no flow on the design sheet walks through ${n === 1 ? "it" : "them"} yet: \`gusteau flows\`.`;
  return `The design sheet's ${f.flows.length} flow${f.flows.length === 1 ? "" : "s"} walk${f.flows.length === 1 ? "s" : ""} through ${f.missing.length ? `${shown} of ${n}` : `all ${n}`} pieces something is done with.${f.missing.length ? " `gusteau flows` lists the rest." : ""}`;
}

/** What check says of the flows, once the sheet has any: pieces none walks through, and flows that aren't one. */
export function flowFailures(f: Flows): Failure[] {
  if (!f.flows.length) return [];
  return [
    ...f.missing.map((a) => ({ severity: 1, rule: "flow.missing", where: `${a.file}#${a.name}`, message: `no flow on the sheet walks through ${a.name} (${a.moments.join(", ")})`, fix: `a <Flow> that does its job step by step with the real ${a.name}; or name it on a gusteau-flow-skip line with why` })),
    ...f.stub.map((id) => ({ severity: 1, rule: "flow.steps", where: `${f.flows.find((x) => x.id === id)!.file} #${id}`, message: `the flow ${id} has fewer than two steps`, fix: "each step: what they do, what happens, the real pieces as they are then" })),
  ];
}

const QUESTION: Record<string, string> = { fail: "what shows when it fails?", undo: "can it be taken back, or is it asked first?", empty: "what shows when there is nothing?" };

/** `gusteau flows`, as a reader wants it. */
export function formatFlows(f: Flows, name: string): string {
  if (!f.acts.length && !f.flows.length) return `${name}: nothing found that is done in it (no form, removal, or anything that loads)`;
  const out = [`${name}: ${f.flows.length ? `${f.flows.length} flow${f.flows.length === 1 ? "" : "s"} on the design sheet${f.acts.length ? `, through ${f.acts.length - f.missing.length} of ${f.acts.length} pieces something is done with` : ""}.` : `${f.acts.length} pieces something is done with, and no flow on the design sheet yet.${f.sheet ? "" : " There is no sheet either: gusteau sheet init."}`}`];
  if (f.flows.length) out.push("", ...f.flows.map((x) => `  ${x.id.padEnd(28)} ${x.steps} step${x.steps === 1 ? "" : "s"}${x.moments.length ? `  ${x.moments.join(", ")}` : ""}`));
  if (f.missing.length) out.push("", `No flow walks through (${f.missing.length}):`, ...f.missing.map((a) => `  ${a.name.padEnd(28)} ${a.moments.join(", ").padEnd(20)} ${a.file}`));
  const open = f.acts.filter((a) => a.open.length && !a.skipped);
  if (open.length) out.push("", "Its code doesn't say (look, and settle it in the flow):", ...open.map((a) => `  ${a.name.padEnd(28)} ${a.open.map((m) => QUESTION[m]).join(" ")}`));
  const skipped = f.acts.filter((a) => a.skipped);
  if (skipped.length) out.push("", `Left out on purpose: ${skipped.map((a) => `${a.name} (${a.skipped})`).join("; ")}`);
  if (f.stub.length) out.push("", `Flows with fewer than two steps: ${f.stub.join(", ")}`);
  if (f.flows.length && !f.missing.length && !f.stub.length) out.push("", `${f.acts.length ? "Every piece something is done with is in a flow. Now do" : "Do"} each one yourself, in the app.`);
  return out.join("\n");
}
