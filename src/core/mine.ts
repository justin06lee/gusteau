import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { isTemp, loadProject, mainWorktree } from "./project";
import { globalHome, readJson, slugify, writeJson, writeText } from "./store";

/**
 * Everything the user ever asked a coding agent for, gathered so their taste can be read out of it. Agents keep
 * transcripts of every session on the user's machine; `mine` reads the user's own prompts out of them (never the
 * agent's replies or tool output), cleans off what the harness wrapped around them, names the project each was
 * said in, and keeps the ones about how things look and how they work, with the short replies around them, which is where
 * corrections live ("nah, smaller", "yes like that"). It writes one file per project for an agent to read and
 * distil with `gusteau learn`. Nothing leaves the machine: the files go to gusteau's home.
 *
 * Read: Claude Code (every `~/.claude*` config folder, and $CLAUDE_CONFIG_DIR), Codex (`~/.codex/sessions`),
 * Grok (`~/.grok/sessions`), OpenCode (its SQLite store), Gemini CLI (`~/.gemini/tmp`) and ruri (`~/.config/ruri/turns`).
 */
export type Prompt = {
  text: string;
  /** ISO time it was sent, when the transcript says. */
  at: string;
  /** The project it was said in, by name. */
  project: string;
  cwd: string;
  source: "claude" | "codex" | "grok" | "opencode" | "gemini" | "ruri";
  session: string;
  /** How much it is about how things look or work: 0 not at all. */
  score: number;
  /** Which of the two its words speak of; both, when both. */
  about?: ("ux" | "ui")[];
  /** Kept only because it sits next to one that is about look and feel. */
  near?: true;
  /** Another agent passing on what the user wants, not the user typing: it counts only where it quotes them. */
  relayed?: true;
};

export type MineOptions = {
  home?: string;
  /** Only prompts sent on or after this day (YYYY-MM-DD). */
  since?: string;
  /** Only these projects, by name. */
  projects?: string[];
  /** Every prompt, not only the ones about how things look and work. */
  all?: boolean;
  /** Only the ones about how things work (`ux`), or how they look (`ui`). `ux` is a read of its own, kept apart in `mine/ux/`. */
  about?: "ux" | "ui";
  /** Prompts said in temp folders too (scratch runs, automated sessions). */
  temp?: boolean;
  /** Cut a prompt longer than this (pasted logs and files); 0 keeps all of it. */
  cut?: number;
  /** What the user is called (their name, their handle): a prompt that speaks of them by name was written by another agent. */
  me?: string[];
};

// ── cleaning ──────────────────────────────────────────────────────────────────

/** What a harness wraps around or into a prompt: reminders, context blocks, command echoes, other agents' messages. */
export function cleanPrompt(raw: string): string {
  let s = raw;
  let before: string;
  // a block a harness opens the prompt with, whole and first, since it may quote other blocks: its tag is named
  // like no HTML element (<while-you-were-away>, <agent_context>), and the user's words come after its last close
  do { before = s; s = s.replace(/^\s*<(?!command-name)([a-z]+[-_][\w-]*)(\s[^>]*)?>[\s\S]*<\/\1>/, ""); } while (s !== before);
  do {
    before = s;
    s = s
      // blocks a harness adds, whole: <system-reminder>, <ruri:context>, <environment_context>, <task-notification>…
      .replace(/<([a-z][\w-]*:[\w-]+|system-reminder|environment_context|user_instructions|task-notification|memory-update|local-command-stdout|local-command-stderr|local-command-caveat|command-message|command-args|compacted-history|ide_selection|ide_opened_file|pasted_content|bash-input|bash-stdout|bash-stderr|user-prompt-submit-hook|handoff-note|relevant)(\s[^>]*)?>[\s\S]*?<\/\1>/g, "")
      // a slash command keeps its name
      .replace(/<command-name>\s*([\s\S]*?)\s*<\/command-name>/g, "$1");
  } while (s !== before);
  // a harness's own lines: a restart, an interruption, the order to carry on after a compaction
  s = s.split("\n").filter((l) => !HARNESS_LINE.test(l)).join("\n");
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

const HARNESS_LINE = /^(↻ |↩ |Carry on from where it leaves off, now|That is .{1,40}'s answer to the message you sent|It interrupted you: |This came from another agent working in ruri|ruri was restarted while |The user stopped .{1,40}'s turn on your message|You sent it for .{1,40}'s message|Your next message bears on these earlier exchanges)/;

/** Lines that are a harness or another agent talking, not the user. */
const NOT_THE_USER = /^(Caveat:|\[Request interrupted|This session is being continued|Hi,? (this is|it'?s) the .{1,40} chat|From the .{1,40} chat|[\w.-]{2,24} here[.,:]|<[a-z-]+:|\/[\w:-]+$)/;

/** A prompt that opens by saying whose behalf it is on: "(otto, for Sam) …". */
const RELAY = /^\(\s*[\w .-]{2,24}, for [\w .-]{2,24}[,)]/;
/** …or whom it is from: "From otto (for Sam): …", "Resending from otto …". */
const FROM = /^(?:Resending\b.{0,80}?|Addendum |Also |More |Direction |Feedback )?[Ff]rom (?!the\b|my\b|this\b|now\b|what\b|here\b|there\b|git\b)[\w'-]{2,24}(?:'s chat)?(?: \([^)\n]{0,60}\))?[:.,]/;
/** Does this prompt speak of the user by name? Then someone else wrote it. A name inside a path, a handle or an address doesn't count. */
export function relayed(text: string, me: string[] = []): boolean {
  if (RELAY.test(text) || FROM.test(text)) return true;
  // set out like a report (a table, bold labels, code spans throughout): an agent's answer, delivered as a prompt
  if (/^\|.+\|\s*\n\|[\s:|-]+\|\s*$/m.test(text) || (text.match(/\*\*[^*\n]{2,60}\*\*/g) ?? []).length >= 3 || (text.match(/`[^`\n]{2,60}`/g) ?? []).length >= 6) return true;
  return me.filter(Boolean).some((n) => new RegExp(`(?<![\\w./@-])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w|[./@-]\\w)`).test(text));
}

// ── what is about look and feel ───────────────────────────────────────────────

const STRONG = /\b(ui|ux|design(s|ed|ing)?|font|fonts|typeface|typography|serif|sans|monospace|headings?|italic|colou?rs?|padding|margins?|spacing|rounded|radius|corners?|shadows?|gradient|opacity|blur|glass|hover|animat\w+|transitions?|dark mode|light mode|theme|themes|themed|sidebar|navbar|nav bar|modal|popover|dropdown|tooltip|icons?|buttons?|layout|aesthetic\w*|ugly|pretty|beautiful|sleek|minimal\w*|cluttered|cramped|whitespace|white space|looks? (like|good|bad|off|weird|wrong|great|clean|ugly|nice)|pixels?|px|taste|vibe|mockup|sketch|figma|landing page|hero|logo|banner|skeleton|spinner|loader|toast|hierarchy|contrast|alignment|aligned|centered|bigger|smaller|thicker|thinner|bolder|lighter|darker|brighter|too (big|small|large|much|many|dark|bright|bold|thin|thick|wide|narrow|tall|loud|busy))\b/i;
const WEAK = /\b(look|looks|feel|feels|style|styled|styles|clean|simple|card|cards|border|borders|center|align|size|sizes|width|height|gap|scroll|scrolling|screen|page|menu|panel|header|footer|title|text|label|line|grid|row|column|image|picture|background|foreground|top|bottom|left|right|smooth|snappy|fade|slide|pop|flat|tone|accent|muted|bold|italic|weight|dense|roomy|tight|loose|show|hide|visible)\b/gi;

/** 2 and up for a prompt that is plainly about look and feel, 1 for one that may be, 0 otherwise. */
export function designScore(text: string): number {
  const t = text.slice(0, 6000);
  if (STRONG.test(t)) return 2;
  return new Set((t.match(WEAK) ?? []).map((w) => w.toLowerCase())).size >= 3 ? 1 : 0;
}

/** What happens, when, how many steps it takes, what is asked, what goes wrong, what is remembered. */
const WORKS = /\b(ux|user experience|usability|intuitive|unintuitive|confus\w+|friction|annoying|tedious|flow|workflow|onboarding|steps?|clicks?|clicking|tap|double[- ]click|right[- ]click|press(es|ing)?|hotkeys?|shortcuts?|keyboard|arrow keys|drag|drop|swipe|undo|redo|cancel|confirm\w*|are you sure|loading|loads|progress|slow|instant\w*|laggy|latency|wait(ing|s)?|stuck|freez\w+|error(s)?|fail(s|ed)?|retr(y|ies)|offline|notif\w+|remind|toast|auto-?\w*|automatic\w*|by itself|on its own|default(s)?|remember(s|ed)?|persist\w*|lose|lost|draft|resume|sync\w*|search|filter|navigate|navigation|find|select(ed|ion)?|picker|choose|options?|settings?|toggle|switch(ing)?|type in|typing|prompt box|ask(s|ing)? (me|the user|for)|every time|each time|by default|should (just|be able|not have to|only|open|go|show|close|stay)|shouldn'?t have to|(have|need|want) to be able|be able to|instead of having|when (i|you|we|the user|someone|they)|so that (i|you|they|the user)|can'?t (find|see|tell|click|get|figure)|hard to|easy to|easier)\b/i;
/** 2 for a prompt that plainly says how something should work; 1 for one that may. A long paste or a task about code alone scores less. */
export function uxScore(text: string): number {
  const t = text.slice(0, 6000);
  const hits = new Set([...t.matchAll(new RegExp(WORKS.source, "gi"))].map((m) => m[0].toLowerCase()));
  return hits.size >= 2 || /\b(ux|user experience|intuitive|confusing|shortcuts?|undo|onboarding|by itself|shouldn'?t have to|be able to)\b/i.test(t) ? 2 : hits.size;
}

// ── which project ─────────────────────────────────────────────────────────────

const named = new Map<string, string>();
/** The project a folder belongs to, by the name the user would call it. */
export function projectOf(cwd: string): string {
  if (!cwd) return "unknown";
  const hit = named.get(cwd);
  if (hit) return hit;
  const home = homedir();
  let name: string | undefined;
  if (existsSync(cwd)) {
    // the repository it is in; a git worktree counts as its repository
    for (let d = resolve(cwd); d !== dirname(d) && d !== home; d = dirname(d)) {
      if (!existsSync(join(d, ".git"))) continue;
      const repo = mainWorktree(d);
      name = loadProject(repo).name ?? basename(repo);
      break;
    }
  }
  if (!name) {
    // a folder that has moved or gone: read the name off the path
    const parts = cwd.split(/[\\/]/).filter(Boolean);
    const host = parts.findIndex((p) => /^(github\.com|gitlab\.com|bitbucket\.org)$/.test(p));
    name = host >= 0 && parts[host + 2] ? parts[host + 2] : resolve(cwd) === home || !parts.length ? "home" : parts[parts.length - 1];
  }
  named.set(cwd, name!);
  return name!;
}

// ── the transcripts ───────────────────────────────────────────────────────────

type Raw = Omit<Prompt, "project" | "score">;
const text = (f: string) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
const dirs = (d: string) => { try { return readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(d, e.name)); } catch { return []; } };
const files = (d: string, ext: string): string[] => { try { return readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name), ext) : e.name.endsWith(ext) ? [join(d, e.name)] : [])); } catch { return []; } };
const iso = (t: unknown): string => { try { return typeof t === "number" ? new Date(t).toISOString() : typeof t === "string" ? t : ""; } catch { return ""; } };

/** Claude Code: one JSONL per session under `<config>/projects/<folder>/`; the user's lines are the ones with no tool result. */
function claude(home: string): Raw[] {
  // $CLAUDE_CONFIG_DIR may sit outside the home folder; it counts when it is this user's own home being read
  const configs = new Set([...dirs(home).filter((d) => /^\.claude(-[\w.-]+)?$/.test(basename(d))), ...(process.env.CLAUDE_CONFIG_DIR && home === homedir() ? [resolve(process.env.CLAUDE_CONFIG_DIR)] : [])]);
  const out: Raw[] = [];
  for (const config of configs)
    for (const project of dirs(join(config, "projects")))
      for (const f of files(project, ".jsonl")) {
        if (f.includes(`${sep}subagents${sep}`)) continue;
        for (const line of text(f).split("\n")) {
          if (!line.includes('"type":"user"')) continue;
          let j: any;
          try { j = JSON.parse(line); } catch { continue; }
          if (j.type !== "user" || j.isSidechain || j.isMeta || j.isCompactSummary) continue;
          const c = j.message?.content;
          const said = typeof c === "string" ? c : Array.isArray(c) && !c.some((x: any) => x.type === "tool_result") ? c.filter((x: any) => x.type === "text").map((x: any) => x.text).join("\n") : "";
          if (said) out.push({ text: said, at: iso(j.timestamp), cwd: j.cwd ?? "", source: "claude", session: j.sessionId ?? basename(f, ".jsonl") });
        }
      }
  return out;
}

/** Codex: one JSONL per session; the folder is in its first line, the user's messages are `UserMessage` items (or older `user_message` events). */
function codex(home: string): Raw[] {
  const out: Raw[] = [];
  for (const f of files(join(home, ".codex", "sessions"), ".jsonl")) {
    let cwd = "";
    const mine: Raw[] = [], fallback: Raw[] = [];
    for (const line of text(f).split("\n")) {
      if (!line) continue;
      let j: any;
      try { j = JSON.parse(line); } catch { continue; }
      const p = j.payload ?? j;
      if (j.type === "session_meta" || p.cwd) cwd ||= p.cwd ?? "";
      const at = iso(j.timestamp);
      if (p.type === "item_completed" && p.item?.type === "UserMessage") mine.push({ text: (p.item.content ?? []).map((x: any) => x.text ?? "").join("\n"), at, cwd, source: "codex", session: basename(f, ".jsonl") });
      else if (p.type === "user_message" && typeof p.message === "string") mine.push({ text: p.message, at, cwd, source: "codex", session: basename(f, ".jsonl") });
      else if (p.type === "message" && p.role === "user") fallback.push({ text: (p.content ?? []).map((x: any) => x.text ?? "").join("\n"), at, cwd, source: "codex", session: basename(f, ".jsonl") });
    }
    out.push(...(mine.length ? mine : fallback).map((m) => ({ ...m, cwd: m.cwd || cwd })));
  }
  return out;
}

/** Grok: a `prompt_history.jsonl` per folder, the folder's path URL-encoded in the directory's name. */
function grok(home: string): Raw[] {
  const out: Raw[] = [];
  for (const d of dirs(join(home, ".grok", "sessions"))) {
    let cwd = basename(d);
    try { cwd = decodeURIComponent(cwd); } catch { /* as it is */ }
    for (const line of text(join(d, "prompt_history.jsonl")).split("\n")) {
      if (!line) continue;
      try { const j = JSON.parse(line); if (j.prompt && !j.is_bash) out.push({ text: j.prompt, at: iso(j.timestamp), cwd, source: "grok", session: j.session_id ?? "" }); } catch { /* a broken line */ }
    }
  }
  return out;
}

/** OpenCode: a SQLite store; a user message's words are its text parts. */
function opencode(home: string): Raw[] {
  const db = join(home, ".local", "share", "opencode", "opencode.db");
  if (!existsSync(db)) return [];
  try {
    const { Database } = require("bun:sqlite") as typeof import("bun:sqlite");
    const d = new Database(db, { readonly: true });
    const rows = d.query(`select m.id, m.time_created t, m.session_id s, m.data md, se.directory dir, group_concat(json_extract(p.data, '$.text'), char(10)) said
      from message m join session se on se.id = m.session_id join part p on p.message_id = m.id
      where json_extract(m.data, '$.role') = 'user' and json_extract(p.data, '$.type') = 'text' group by m.id`).all() as any[];
    d.close();
    return rows.filter((r) => r.said).map((r) => ({ text: r.said, at: iso(r.t), cwd: r.dir ?? "", source: "opencode" as const, session: r.s }));
  } catch { return []; }
}

/** Gemini CLI: `~/.gemini/tmp/<project hash>/logs.json`, a list of what the user typed. The folder isn't kept, only its hash. */
function gemini(home: string): Raw[] {
  const out: Raw[] = [];
  for (const d of dirs(join(home, ".gemini", "tmp"))) {
    const log = readJson<any[] | null>(join(d, "logs.json"), null);
    if (!Array.isArray(log)) continue;
    for (const m of log) if (m?.type === "user" && typeof m.message === "string") out.push({ text: m.message, at: iso(m.timestamp), cwd: "", source: "gemini", session: m.sessionId ?? basename(d) });
  }
  return out;
}

/**
 * ruri: a markdown file per exchange under `turns/<chat>/`, the user's words under `## User`; `projects.json`
 * says which project each chat belongs to. It keeps exchanges after the agent's own transcript is gone.
 */
function ruri(home: string): Raw[] {
  const base = join(home, ".config", "ruri");
  const chats = new Map<string, string>();
  for (const p of readJson<{ projects?: { path?: string; sessions?: { id: string }[] }[] } | null>(join(base, "projects.json"), null)?.projects ?? [])
    for (const c of p.sessions ?? []) if (p.path) chats.set(c.id, p.path);
  const out: Raw[] = [];
  for (const d of dirs(join(base, "turns")))
    for (const f of files(d, ".md")) {
      const t = text(f);
      const said = /^## User\n+([\s\S]*?)(?=\n## (?:Tools|Assistant|Attachments)\n|$(?![\s\S]))/m.exec(t)?.[1];
      if (said) out.push({ text: said, at: /^# Exchange \d+ — (\S+)/.exec(t)?.[1] ?? "", cwd: chats.get(basename(d)) ?? "", source: "ruri", session: basename(d) });
    }
  return out;
}

// ── mining ────────────────────────────────────────────────────────────────────

export type Mined = { prompts: Prompt[]; read: number; byProject: Record<string, number>; bySource: Record<string, number> };

/** What a prompt is about, and how plainly. A word or two about working counts only beside one about looks, or on its own when plain. */
function about(text: string, only?: "ux" | "ui"): Pick<Prompt, "score" | "about"> {
  const ui = designScore(text), ux = uxScore(text);
  const is = [...(ux >= 2 ? ["ux" as const] : []), ...(ui >= 1 ? ["ui" as const] : [])];
  return { score: only === "ux" ? (ux >= 2 ? ux : 0) : only === "ui" ? ui : Math.max(ui, ux >= 2 ? ux : 0), ...(is.length ? { about: is } : {}) };
}

/** The user's prompts from every agent's transcripts: cleaned, once each, named for their project, oldest first. */
export function collect(opts: MineOptions = {}): Mined {
  const home = opts.home ?? homedir();
  const raw = [...claude(home), ...ruri(home), ...codex(home), ...grok(home), ...opencode(home), ...gemini(home)];
  const seen = new Set<string>();
  const all: Prompt[] = [];
  for (const r of raw) {
    const said = cleanPrompt(r.text);
    if (said.length < 3 || NOT_THE_USER.test(said)) continue;
    if (!opts.temp && r.cwd && isTemp(r.cwd)) continue;
    if (opts.since && r.at && r.at.slice(0, 10) < opts.since) continue;
    // the same words in the same project are one prompt: a resumed session repeats its history
    const project = r.cwd ? projectOf(r.cwd) : "unknown";
    const key = project + "\n" + said.slice(0, 400);
    if (seen.has(key)) continue;
    seen.add(key);
    if (opts.projects?.length && !opts.projects.some((p) => slugify(p) === slugify(project))) continue;
    all.push({ ...r, text: said, project, ...about(said, opts.about), ...(relayed(said, opts.me) ? { relayed: true as const } : {}) });
  }
  all.sort((a, b) => a.at.localeCompare(b.at));
  // the same long opening over and over in one project is a script sending prompts, not a person
  const openings = new Map<string, Prompt[]>();
  for (const p of all) if (p.text.length > 200) { const k = p.project + "\n" + p.text.slice(0, 120); openings.set(k, [...(openings.get(k) ?? []), p]); }
  for (const same of openings.values()) if (same.length > 3) for (const p of same) p.relayed = true;
  // a short prompt beside one about look and feel, in the same session, is likely its follow-up or what it answers
  const kept = opts.all ? all : (() => {
    const bySession = new Map<string, Prompt[]>();
    for (const p of all) bySession.set(p.source + p.session, [...(bySession.get(p.source + p.session) ?? []), p]);
    const keep = new Set<Prompt>();
    for (const run of bySession.values())
      run.forEach((p, i) => {
        if (p.score < 1) return;
        keep.add(p);
        for (const n of [run[i - 1], run[i + 1]]) if (n && n.score < 1 && n.text.length <= 400 && !keep.has(n)) { n.near = true; keep.add(n); }
      });
    return all.filter((p) => keep.has(p));
  })();
  const count = (key: (p: Prompt) => string) => kept.reduce<Record<string, number>>((m, p) => ((m[key(p)] = (m[key(p)] ?? 0) + 1), m), {});
  return { prompts: kept, read: all.length, byProject: count((p) => p.project), bySource: count((p) => p.source) };
}

/** How long a file is to read. */
export const readingSize = (chars: number) => (chars < 4000 ? "under 1k tokens" : `about ${Math.round(chars / 4000)}k tokens`);

/** Where a run's files go: `<gusteau home>/mine`. */
export const mineDir = (about?: "ux" | "ui") => join(globalHome(), "mine", ...(about === "ux" ? ["ux"] : []));

const cutAt = (s: string, n: number) => (n && s.length > n ? `${s.slice(0, n).trimEnd()}\n[… ${s.length - n} more characters cut: likely pasted material]` : s);

/** One project's prompts as a file to read: by day and session, each numbered so a finding can cite it. */
export function projectFile(name: string, prompts: Prompt[], cut = 2500): string {
  const out = [`# ${name}: what the user said`, "", `${prompts.length} prompts, oldest first. Each is the user's own words, cut off where it ran long. A line marked (near) isn't about how things look or work itself: it sits next to one that is, in the same session. (ux), (ui) and (ux ui) say which its words speak of. One marked (relayed) was written by another agent passing on what the user wants: it counts only where it quotes them.`, ""];
  let head = "";
  prompts.forEach((p, i) => {
    const h = `## ${p.at.slice(0, 10) || "no date"} · ${p.source} · ${p.session.slice(0, 8)}${p.cwd ? ` · ${p.cwd}` : ""}`;
    if (h !== head) { out.push(h, ""); head = h; }
    out.push(`[${i + 1}]${p.near ? " (near)" : p.about ? ` (${p.about.join(" ")})` : ""}${p.relayed ? " (relayed)" : ""} ${cutAt(p.text, cut)}`, "");
  });
  return out.join("\n");
}

export type MineResult = Mined & { dir: string; files: { project: string; file: string; prompts: number; chars: number }[] };

/** Gather the prompts and write them out for reading: a file per project, an index, and everything as JSONL. */
export function mine(opts: MineOptions & { out?: string } = {}): MineResult {
  const dir = resolve(opts.out ?? mineDir(opts.about));
  // the names given once are remembered for the next run
  const me = opts.me?.length ? opts.me : [dir, mineDir()].map((d) => readJson<{ me?: string[] } | null>(join(d, "state.json"), null)?.me).find((x) => x?.length);
  const found = collect({ ...opts, me });
  const byProject = new Map<string, Prompt[]>();
  for (const p of found.prompts) byProject.set(p.project, [...(byProject.get(p.project) ?? []), p]);
  // the files an earlier run wrote here go first: a project with nothing left to read shouldn't keep a stale file
  for (const f of readJson<{ files?: string[] } | null>(join(dir, "state.json"), null)?.files ?? []) rmSync(join(dir, basename(f)), { force: true });
  const written = [...byProject].sort((a, b) => b[1].length - a[1].length).map(([project, prompts]) => {
    const file = join(dir, `${slugify(project) || "unknown"}.md`);
    const body = projectFile(project, prompts, opts.cut ?? 2500);
    writeText(file, body);
    return { project, file, prompts: prompts.length, chars: body.length };
  });
  writeText(join(dir, "prompts.jsonl"), found.prompts.map((p) => JSON.stringify(p)).join("\n") + "\n");
  const last = found.prompts.at(-1)?.at.slice(0, 10) ?? "";
  writeJson(join(dir, "state.json"), { ranAt: new Date().toISOString(), through: last, since: opts.since ?? null, read: found.read, kept: found.prompts.length, ...(me?.length ? { me } : {}), files: written.map((w) => basename(w.file)) });
  writeText(join(dir, "index.md"), [
    "# Mined prompts", "",
    `${found.prompts.length} prompts kept of ${found.read} read${opts.since ? `, since ${opts.since}` : ""}${opts.all ? " (all of them)" : ` (the ones about ${opts.about === "ux" ? "how things work" : opts.about === "ui" ? "look and feel" : "how things look and work"}, and the short replies around them)`}, from ${Object.entries(found.bySource).map(([s, n]) => `${s} ${n}`).join(", ") || "no transcripts"}.`,
    "", "Read each project's file and record the taste in it with `gusteau learn --project <name>` (the gusteau skill's `references/mining.md` says how). Tick a project off here when it is done.", "",
    ...written.map((w) => `- [ ] ${w.project}: ${w.prompts} prompts, ${readingSize(w.chars)} — ${basename(w.file)}`), "",
  ].join("\n"));
  return { ...found, dir, files: written };
}

/** The day the last run read through, so the next can start there (`gusteau mine --new`). */
export const lastMined = (about?: "ux"): string | null => readJson<{ through?: string } | null>(join(mineDir(about), "state.json"), null)?.through ?? null;

/** Is there anything on this machine to mine? Which agents' transcripts are here. */
export function sources(home = homedir()): string[] {
  const has = (p: string) => { try { return statSync(p).isDirectory() || statSync(p).isFile(); } catch { return false; } };
  return [
    ...(dirs(home).some((d) => /^\.claude(-[\w.-]+)?$/.test(basename(d)) && has(join(d, "projects"))) ? ["claude"] : []),
    ...(has(join(home, ".codex", "sessions")) ? ["codex"] : []),
    ...(has(join(home, ".grok", "sessions")) ? ["grok"] : []),
    ...(has(join(home, ".local", "share", "opencode", "opencode.db")) ? ["opencode"] : []),
    ...(has(join(home, ".gemini", "tmp")) ? ["gemini"] : []),
    ...(has(join(home, ".config", "ruri", "turns")) ? ["ruri"] : []),
  ];
}
