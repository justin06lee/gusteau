#!/usr/bin/env bun
import { parseArgs } from "node:util";
import pkg from "../package.json";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { compileBrief } from "./core/brief";
import { check, type Report } from "./core/check";
import { initProject } from "./core/init";
import { KINDS, loadKind, saveKind, type Kind } from "./core/kind";
import { addRejection, effectiveRejections, forgetRejection, loadRejections } from "./core/rejections";
import { demote, editPref, editTopic, forgetPref, globalCandidates, isActive, learnFromProject, loadPrefs, looksElsewhere, effectivePrefs, observe, promote, replacePref, support, type Edit, type Pref, type Scope, type Strength } from "./core/prefs";
import { existsSync as there } from "node:fs";
import { resolve as abs, join as joined } from "node:path";
import { FORMS, findProject, platformOf, platformRoots, projectByName, pruneProjects, register, resolveRoot, reviewPath, tasteRoot, type Form } from "./core/project";
import { keepLike, listProjects, PARTS, tasteOf, type Part } from "./core/like";
import { readingSize, lastMined, mine, sources } from "./core/mine";
import { loadTypes, saveType, setType, typeOf } from "./core/types";
import { addPlatform } from "./core/platform";
import { formatInbox, inbox, localTime, reply, showItem } from "./core/review";
import { initSheet, serveSheet, sheetTemplate, STACKS, type Stack } from "./core/sheet";
import { flows, formatFlows } from "./core/flows";
import { loadMoments, momentNamed, saveMoment } from "./core/moments";
import { formatMap, formatMoment, isSide, momentOf, mapJson, sideOf, SIDES, unkept, uxMap, type Side } from "./core/ux";
import { audit, formatAudit } from "./core/audit";
import { projectName } from "./core/project";
import { primer, PRIMERS } from "./core/primers";
import { lookupRef, refTemplate, saveRef } from "./core/refs";
import { AGENTS_SNIPPET } from "./core/agents";
import { exportTokens, type Format } from "./core/export";
import { loadTokens } from "./core/tokens";
import { formatTaste, taste } from "./core/taste";

const USAGE = `gusteau: a taste layer for agents

  gusteau init "<what you're building>" [--name <name>] [--type <type>] [--like <project>] [--kind product|marketing|terminal]
               [--platforms web,desktop,mobile] [--force]
  gusteau types | type [set <name>] | type add <name> --is "<what it is>" [--kind ..] [--words a,b]
                                     what this project is (a website, an app, a harness…): taste is kept per type
  gusteau projects [--prune] | projects add <name> [--dir <folder>] [--type <type>]
                                     every project gusteau keeps taste for, by name
  gusteau map [<moment or topic>] [--gaps] [--json]
                                     how things should work here, by moment, each with the look that carries it
  gusteau moments [<name>] | moments add <name> --is "<what it is>"
                                     the moments of using a thing (waiting, failing, undoing…): what each has to
                                     answer, and the UI that usually carries it
  gusteau like <project[:platform]> [--only ux,ui,tokens,prefs,rejections,decisions,where] [--keep | --drop]
                                     another project's whole taste, by name; --keep puts it in this project's brief
  gusteau mine [--new | --since <date>] [--about ux|ui] [--all] [--projects a,b] [--me <your name,..>] [--out <dir>] [--json]
                                     every prompt you wrote to a coding agent, by project, ready to read taste out of
  gusteau platform add <name> [--dir <folder>] [--form web|desktop|mobile] [--code <folders>] [--force] | platform list
  gusteau kind [product|marketing|terminal]
  gusteau brief [--like <project,..>]
  gusteau export [--format css|ts] [--out <file>]
  gusteau check [--root <dir>] [--tokens <file>] [--json] [--limit <n>]
  gusteau taste <file or url> [--width <px>] [--json]
  gusteau sheet init [--stack next|vite|react-bun|html|swiftui] [--dir <folder>] [--force]
  gusteau sheet serve [--port 4747] [--host 127.0.0.1]   the review endpoint (and an HTML sheet) for a sheet with no server
  gusteau flows [--json]             how it works: every piece something is done with, and which no flow on the sheet
                                     walks through
  gusteau sheet template [next|vite|react-bun|html|swiftui]   a fresh sheet's page, printed
  gusteau sheet audit [--json]       every component, page and icon in the code, and which the sheet doesn't show
  gusteau review [--json] | review show <item> | review reply <item> "<text>" [--applied <pref ids>]
  gusteau learn --says "<taste, in their words>" [--item <sheet item> --quote "<what they said>"] [--topic <topic>]
                [--why ..] [--instead ..] [--scope platform|project|type|global] [--type <type>] [--strength hard|strong|lean]
                [--tags a,b] [--replaces <id>] [--at <YYYY-MM-DD>] [--see <file or project:file>,..]
                [--side ux|ui|work]     how it works, how it looks, or how to work with them
                [--moment <moment>]     how it works: when (gusteau moments)
                [--serves <topic or moment>,..]   how it looks: the behaviour it carries
  gusteau learn --supports <id> | --against <id>  [--item <sheet item> --quote "<what they said>"] [--verdict approve|change|discuss]
  gusteau learn --from-project
  gusteau replace <old id> <newer id>   retire a kept pref the user changed their mind about, for one already kept (the fix for a missed --replaces)
  gusteau edit <id> [--says ..] [--topic ..] [--why ..] [--instead ..] [--strength ..] [--see ..] [--tags ..]
                                        [--side ..] [--moment ..] [--serves ..]
                                        put a kept pref right: its wording, topic, reason; its evidence stays ("" takes a field away)
  gusteau edit <topic> --side ..        the same for every pref on a topic, in every project and level
  gusteau forget <id>                   take away a pref or rejection recorded by mistake
  gusteau reject --tried "<what was tried>" [--said "<their words>"] [--instead ..] [--scope platform|project|type|global] [--type <type>]
  gusteau prefs [--scope project|type|global] [--type <type>] [--side ux|ui|work|unsorted] [--all]
  gusteau rejections [--scope project|type|global] [--type <type>]
  gusteau candidates | promote <id or text> | demote <id>
  gusteau ref <name> | ref save <name> <file> | ref template
  gusteau primer <name>
  gusteau agents
  gusteau mcp

  --platform <name> works on one of a product's platforms (web, desktop, mobile…): its own tokens, sheet,
  and review. At a product with platforms, check and review go through each of them.
  --project <name> works on a project by its name, from anywhere: taste for one gusteau isn't set up in yet
  is kept in gusteau's home until it is.
`;

const OPTIONS = {
  allowPositionals: true,
  options: {
    root: { type: "string" }, tokens: { type: "string" }, json: { type: "boolean" }, limit: { type: "string" },
    name: { type: "string" },
    side: { type: "string" }, moment: { type: "string" }, serves: { type: "string" }, gaps: { type: "boolean" }, about: { type: "string" }, force: { type: "boolean" }, kind: { type: "string" },
    tried: { type: "string" }, said: { type: "string" },
    says: { type: "string" }, why: { type: "string" }, instead: { type: "string" }, scope: { type: "string" },
    strength: { type: "string" }, tags: { type: "string" }, "from-project": { type: "boolean" },
    level: { type: "string" },
    format: { type: "string" }, out: { type: "string" }, width: { type: "string" },
    topic: { type: "string" }, item: { type: "string" }, quote: { type: "string" }, supports: { type: "string" }, against: { type: "string" },
    replaces: { type: "string" }, verdict: { type: "string" }, applied: { type: "string" }, stack: { type: "string" }, dir: { type: "string" }, port: { type: "string" }, host: { type: "string" }, all: { type: "boolean" },
    platform: { type: "string" }, platforms: { type: "string" }, form: { type: "string" }, code: { type: "string" },
    project: { type: "string" }, type: { type: "string" }, like: { type: "string" }, only: { type: "string" }, keep: { type: "boolean" }, drop: { type: "boolean" },
    is: { type: "string" }, words: { type: "string" }, at: { type: "string" }, see: { type: "string" }, prune: { type: "boolean" },
    new: { type: "boolean" }, since: { type: "string" }, projects: { type: "string" }, temp: { type: "boolean" }, cut: { type: "string" }, me: { type: "string" },
    help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
  },
} as const;
// an option gusteau doesn't have is said plainly, not thrown as a stack
const { values: o, positionals } = (() => {
  try { return parseArgs(OPTIONS); }
  catch (e) { console.error(`${(e as Error).message.split(". To specify")[0]}. gusteau help lists the commands and their options.`); return process.exit(2); }
})();
if (o.version || positionals[0] === "version") { console.log(pkg.version); process.exit(0); }
const [cmd, ...args] = positionals;
const list = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);
const fail = (msg: string): never => (console.error(msg), process.exit(2));
let root = o.root ?? process.cwd();
try {
  // a project by name: one gusteau knows, or (when taste is being recorded) a profile made for it in gusteau's home
  if (o.project && cmd !== "projects") root = findProject(o.project)?.root ?? (["learn", "reject", "type"].includes(cmd ?? "") ? projectByName(o.project) : fail(`no project "${o.project}": gusteau projects lists the ones known`));
  root = resolveRoot(root, o.platform);
  // these read or write taste, which for a folder gusteau isn't set up in is kept in its home
  if (!o.project && ["brief", "learn", "reject", "prefs", "rejections", "map", "type", "like", "edit", "forget", "replace"].includes(cmd ?? "")) root = tasteRoot(root);
} catch (e) { fail((e as Error).message); }
/** A product with platforms and none chosen: each platform, by name. */
const each = () => (!o.platform && !platformOf(root) ? platformRoots(root) : []);
const kind = (s?: string) => (s && !KINDS.includes(s as Kind) ? fail(`kind is one of ${KINDS.join(", ")}`) : (s as Kind | undefined));

const side = (s?: string) => (s && !SIDES.includes(s as Side) ? fail(`--side is one of ${SIDES.join(", ")}`) : (s as Side | undefined));
/** What a pref is about, short: the moment of a behaviour, or what a look carries. */
const aboutOf = (p: Pref) => { const s = sideOf(p); return !s.known ? "" : s.side === "ux" ? `, ux ${momentOf(p)}` : p.serves?.length ? `, ui for ${p.serves.join(" + ")}` : `, ${s.side}`; };
const prefLine = (p: Pref) =>
  `${p.id}  ${p.scope === "type" ? `type ${p.type}` : p.scope}, ${p.strength}${p.topic ? `, ${p.topic}` : ""}${aboutOf(p)}, ${support(p)} for${p.status && p.status !== "active" ? `, ${p.status}` : ""}  ${p.says}`;

const platformLine = (p: ReturnType<typeof addPlatform>) =>
  `${p.kept ? "kept" : "made"} the ${p.name} platform (${p.form}) at ${relative(process.cwd(), p.root) || "."}: type ${p.tokens.type.scale.join(" ")}, space ${p.tokens.space.join(" ")}, targets ${p.tokens.target}`;

export function formatReport(r: Report, limit = 20): string {
  const lines = r.failures.slice(0, limit).map((f) => `[${f.severity}] ${f.where}  ${f.message}${f.fix ? `  → ${f.fix}` : ""}  (${f.rule})`);
  if (r.failures.length > limit) lines.push(`… ${r.failures.length - limit} more`);
  const c = r.coverage, list = (ids: string[]) => ids.join(", ") || "none";
  const s = r.scanned;
  lines.push(r.passed ? "passed" : `${r.failures.length} failing`,
    s.files ? `read ${s.files} files${s.ignored ? `; ${s.ignored} lines skipped by gusteau-ignore` : ""}`
      : "read no code: none of its files are CSS, HTML, JS/TS, Vue, Svelte, Astro or QML, so only tokens.json was checked",
    `of ${c.total} rules, checked in code: ${list(c.code)}`,
    `  in tokens.json only: ${list(c.tokens.filter((id) => !c.page.includes(id)))}`,
    `  on the rendered page, by gusteau taste: ${list(c.page)}`,
    `  unchecked: ${list(c.unchecked)}`);
  return lines.join("\n");
}

switch (cmd) {
  case "init": {
    const request = args.join(" ") || fail('say what you are building: gusteau init "<request>"');
    try {
      const { dir, tokens, fonts, kind: k, type: t, adopted } = initProject(root, request, { name: o.name, force: o.force, kind: kind(o.kind), type: o.type, like: o.like });
      console.log(`wrote ${dir} for ${tokens.name} (${t ? `${t}, ` : ""}${k})\nfonts ${tokens.font.heading} / ${tokens.font.body}: ${fonts}\naccent ${tokens.color.accent}`);
      if (!t) console.log(`no type yet: gusteau type set <${loadTypes().map((x) => x.name).join("|")}> says what it is, so that type's taste applies`);
      if (adopted) console.log(`moved in ${adopted} prefs gusteau had kept for ${tokens.name} from before it was set up`);
      for (const name of list(o.platforms) ?? []) console.log(platformLine(addPlatform(root, name, { force: o.force })));
    } catch (e) { fail((e as Error).message); }
    break;
  }
  case "platform": {
    const [sub, name] = args;
    if (sub === "add") {
      if (o.form && !FORMS.includes(o.form as Form)) fail(`--form is one of ${FORMS.join(", ")}`);
      try { console.log(platformLine(addPlatform(root, name ?? fail("platform add <name>"), { dir: o.dir, form: o.form as Form | undefined, code: list(o.code), kind: kind(o.kind), force: o.force }))); }
      catch (e) { fail((e as Error).message); }
    } else if (!sub || sub === "list") {
      const ps = platformRoots(root);
      if (!ps.length) console.log("no platforms: one design for the whole project. gusteau platform add <name> gives one its own");
      for (const p of ps) console.log(`${p.name.padEnd(10)} ${p.form.padEnd(8)} ${relative(process.cwd(), p.root) || "."}`);
    } else fail("platform add <name> | platform list");
    break;
  }
  case "kind": {
    if (args[0]) saveKind(kind(args[0])!, root);
    console.log(loadKind(root));
    break;
  }
  case "brief": process.stdout.write(compileBrief(root, { like: list(o.like) })); break;
  case "types":
    for (const t of loadTypes()) console.log(`${t.name.padEnd(12)} ${t.is}${t.kind && t.kind !== "product" ? `  (${t.kind})` : ""}`);
    break;
  case "type": {
    const [sub, name] = args;
    try {
      if (sub === "add") {
        const t = saveType({ name: name ?? fail('type add <name> --is "<what it is>"'), is: o.is as string, kind: kind(o.kind), words: list(o.words) });
        console.log(`${t.name}: ${t.is}`);
      } else if (sub === "set") console.log(`${setType(name ?? fail("type set <name>"), root).name}`);
      else if (sub) fail('type | type set <name> | type add <name> --is "<what it is>"');
      else console.log(typeOf(root) ?? `no type yet: gusteau type set <${loadTypes().map((x) => x.name).join("|")}>`);
    } catch (e) { fail((e as Error).message); }
    break;
  }
  case "projects": {
    if (args[0] === "add") {
      // make a project known by name: the folder itself when gusteau is set up there, else a profile in gusteau's home
      const name = args[1] ?? fail("projects add <name> [--dir <its folder>] [--type <type>]");
      try {
        const dir = o.dir ? abs(o.dir) : undefined;
        const at = dir && there(joined(dir, ".gusteau")) ? (register(dir), dir) : projectByName(name!, dir);
        if (o.type) setType(o.type, at);
        console.log(`${name}${typeOf(at) ? ` (${typeOf(at)})` : ""}: taste kept in ${at}`);
      } catch (e) { fail((e as Error).message); }
      break;
    }
    if (o.prune) for (const p of pruneProjects()) console.log(`forgot ${p.name} (${p.root})`);
    const all = listProjects();
    if (o.json) { console.log(JSON.stringify(all, null, 2)); break; }
    for (const p of all.sort((a, b) => a.name.localeCompare(b.name)))
      console.log(`${p.name.padEnd(22)} ${(p.type ?? "-").padEnd(10)} ${String(p.prefs).padStart(3)} prefs${p.platforms.length ? `  platforms: ${p.platforms.join(", ")}` : ""}${p.profile ? "  (taste kept in gusteau's home)" : p.setUp ? "" : "  (no tokens yet)"}  ${p.root}`);
    break;
  }
  case "like": {
    const ref = args[0] ?? fail("like <project[:platform]>: gusteau projects lists them");
    const only = list(o.only) as Part[] | undefined;
    if (only?.some((x) => !PARTS.includes(x))) fail(`--only takes ${PARTS.join(", ")}`);
    try {
      if (o.keep || o.drop) { const now = keepLike(ref, root, o.drop); console.log(now.length ? `this project draws on: ${now.join(", ")}` : "this project draws on no other"); break; }
    } catch (e) { fail((e as Error).message); }
    const t = tasteOf(ref, only);
    if (t) process.stdout.write(t); else { console.log(`no project "${ref}": gusteau projects lists the ones known`); process.exit(1); }
    break;
  }
  case "mine": {
    const since = o.new ? lastMined(o.about === "ux" ? "ux" : undefined) ?? undefined : o.since;
    const r = mine({ since, all: o.all, projects: list(o.projects), out: o.out, temp: o.temp, cut: o.cut ? Number(o.cut) : undefined, me: list(o.me), about: o.about ? (o.about === "ux" || o.about === "ui" ? o.about : fail("--about is ux or ui")) : undefined });
    if (o.json) { console.log(JSON.stringify({ dir: r.dir, read: r.read, kept: r.prompts.length, bySource: r.bySource, files: r.files }, null, 2)); break; }
    if (!r.read) { console.log(`no prompts found${since ? ` since ${since}` : ""}: looked for ${sources().join(", ") || "Claude Code, Codex, Grok, OpenCode and Gemini CLI transcripts, and found none"}`); break; }
    console.log(`read ${r.read} prompts${since ? ` since ${since}` : ""} (${Object.entries(r.bySource).map(([s, n]) => `${s} ${n}`).join(", ")}), kept ${r.prompts.length}${o.all ? "" : o.about === "ux" ? " about how things work" : o.about === "ui" ? " about look and feel" : " about how things look and work"}`);
    for (const f of r.files.slice(0, 40)) console.log(`  ${String(f.prompts).padStart(4)}  ${f.project.padEnd(24)} ${readingSize(f.chars)}`);
    if (r.files.length > 40) console.log(`  … ${r.files.length - 40} more projects`);
    console.log(`wrote ${r.dir}: index.md, a file per project, prompts.jsonl\nnext: read each file and record the taste in it (the skill's references/mining.md says how)`);
    break;
  }
  case "export": {
    const format = (o.format ?? (o.out?.endsWith(".ts") ? "ts" : "css")) as Format;
    if (format !== "css" && format !== "ts") fail("--format is css or ts");
    const tokens = loadTokens(root) ?? fail("no tokens yet: run gusteau init");
    const text = exportTokens(tokens, format);
    if (o.out) { writeFileSync(o.out, text); console.log(`wrote ${o.out}`); } else process.stdout.write(text);
    break;
  }
  case "check": {
    // a product with platforms: its own code (if any), then each platform against its own tokens
    const places = [{ name: "", root }, ...each()];
    const reports = await Promise.all(places.map(async (p) => ({ ...p, report: await check({ root: p.root, tokens: p.name ? undefined : o.tokens }) })));
    // the product itself is shown when it has code of its own, or something failed there
    const shown = reports.filter((r) => r.name || places.length === 1 || r.report.scanned.files > 0 || !r.report.passed);
    if (o.json) console.log(JSON.stringify(places.length === 1 ? reports[0]!.report : Object.fromEntries(shown.map((r) => [r.name || "product", r.report])), null, 2));
    else console.log(shown.map((r) => (places.length > 1 ? `## ${r.name || "product"}\n` : "") + formatReport(r.report, Number(o.limit ?? 20))).join("\n\n"));
    process.exit(shown.every((r) => r.report.passed) ? 0 : 1);
  }
  case "taste": {
    const target = args[0] ?? fail("taste <file or url>: the page to render");
    try {
      const r = await taste(target, { root, width: o.width ? Number(o.width) : undefined });
      console.log(o.json ? JSON.stringify(r, null, 2) : formatTaste(r));
      process.exit(r.passed ? 0 : 1);
    } catch (e) { fail((e as Error).message); }
  }
  case "learn": {
    if (o["from-project"]) { const added = learnFromProject(root); console.log(`learned ${added.length} prefs and ${added.rejected.length} rejections from this project's decisions and rejected items; the review's notes are read with gusteau review`); break; }
    if (!o.says && !o.supports && !o.against) fail("learn needs --says, --supports <id>, --against <id> or --from-project");
    if (o.scope && !["project", "global", "platform", "type"].includes(o.scope)) fail("--scope is platform, project, type or global");
    if (o.scope === "platform" && !platformOf(root)) fail("--scope platform needs a platform: pass --platform <name>");
    if (o.at && !/^\d{4}-\d{2}-\d{2}$/.test(o.at)) fail("--at is a day: YYYY-MM-DD");
    if (o.strength && !["hard", "strong", "lean"].includes(o.strength)) fail("--strength is hard, strong or lean");
    try {
      const l = observe({
        says: o.says, why: o.why, instead: o.instead, topic: o.topic, tags: list(o.tags), quote: o.quote, item: o.item, level: o.level, verdict: o.verdict,
        scope: o.scope as Scope | undefined, strength: (o.strength ?? (o.item || o.quote ? undefined : "strong")) as Strength | undefined,
        source: o.item || o.quote ? "review" : "manual", supports: o.supports, against: o.against, replaces: o.replaces,
        type: o.type, at: o.at, see: list(o.see), side: side(o.side), moment: o.moment, serves: list(o.serves),
      }, root);
      if (o.json) { console.log(JSON.stringify(l, null, 2)); break; }
      console.log(prefLine(l.pref));
      if (l.superseded) console.log(`  ${l.superseded.status === "superseded" ? "replaces" : "goes against"} ${l.superseded.id} "${l.superseded.says}"`);
      for (const p of l.conflicts) console.log(`  may conflict: ${prefLine(p)}  (a change of mind? gusteau replace ${p.id} ${l.pref.id}; --replaces ${p.id} next time)`);
      for (const p of l.similar) console.log(`  similar: ${prefLine(p)}  (add to it with --supports ${p.id})`);
      const held = o.says ? Object.values(effectivePrefs(root)).flat() : [];
      for (const s of o.says ? unkept(l.pref, held) : []) console.log(`  no behaviour is kept on ${s} here: learn it with --side ux --topic ${s}, or name another (gusteau map)`);
      if (o.says && sideOf(l.pref).side === "ux" && !uxMap(held).some((m) => m.rows.some((r) => r.ux.id === l.pref.id && r.ui.length)))
        console.log(l.pref.topic ? `  no look carries it yet: when they say or approve how it shows, keep that with --serves ${l.pref.topic}` : `  give it a --topic, so the look that carries it can name it`);
      for (const p of l.shared) console.log(`now taste for every platform: ${p.id} "${p.says}" (agreed on ${p.from?.join(", ")})`);
      for (const p of l.promoted) console.log(`now ${p.scope === "type" ? `taste for every ${p.type}` : "global taste"}: ${p.id} "${p.says}" (agreed in ${p.from?.join(", ")}); gusteau demote ${p.id} undoes it`);
      for (const p of l.demoted) console.log(`taken out of ${p.scope === "type" ? `${p.type} taste` : "global taste"}: ${p.id} "${p.says}"; gusteau promote ${p.id} brings it back`);
    } catch (e) { fail((e as Error).message); }
    break;
  }
  case "reject": {
    const tried = o.tried ?? fail('reject needs --tried "<what was tried>"');
    if (o.scope && !["project", "global", "platform", "type"].includes(o.scope)) fail("--scope is platform, project, type or global");
    try {
      const r = addRejection({ tried, said: o.said, instead: o.instead, scope: (o.scope ?? (o.type ? "type" : platformOf(root) ? "platform" : "project")) as "platform" | "project" | "type" | "global", type: o.type, when: o.at, source: "manual" }, root);
      console.log(`${r.id} (${r.scope}${r.type ? ` ${r.type}` : ""})`);
    } catch (e) { fail((e as Error).message); }
    break;
  }
  case "prefs": {
    if (o.side !== "unsorted") side(o.side);
    const inSide = o.side === "unsorted" ? (p: Pref) => !sideOf(p).known : o.side ? isSide(o.side as Side) : () => true;
    for (const scope of (o.scope ? [o.scope] : ["global", "type", "project", ...(platformOf(root) ? ["platform"] : [])]) as Scope[])
      for (const p of loadPrefs(scope, root, scope === "type" ? o.type : undefined).filter((p) => (o.all || isActive(p)) && inSide(p))) console.log(prefLine(p));
    break;
  }
  case "rejections": {
    const rs = o.scope ? loadRejections(o.scope as "global", root, o.scope === "type" ? o.type : undefined) : effectiveRejections(root);
    for (const r of rs) console.log(`${r.id}  ${r.scope === "type" ? `type ${r.type}` : r.scope}${r.when ? `, ${r.when}` : ""}  ${r.tried}${r.instead ? `  → ${r.instead}` : ""}`);
    break;
  }
  case "map": {
    const held = Object.values(effectivePrefs(root)).flat();
    let map = uxMap(held);
    if (args[0]) {
      const m = momentNamed(args[0]);
      map = m ? map.filter((x) => x.moment.name === m.name) : map.map((x) => ({ ...x, rows: x.rows.filter((r) => r.ux.topic === args[0] || r.ux.id === args[0]), ui: [] })).filter((x) => x.rows.length);
      if (!map.length) fail(`no moment or behaviour "${args[0]}": gusteau map lists them`);
    }
    const elsewhere = looksElsewhere(map, root);
    if (o.json) { console.log(mapJson(map, held, elsewhere)); break; }
    console.log(formatMap(map, { gaps: o.gaps && !args[0], prefs: args[0] ? [] : held, elsewhere }) || "every moment has taste, and every behaviour a look");
    break;
  }
  case "moments": {
    if (args[0] === "add") {
      try { console.log(formatMoment(saveMoment({ name: args[1] ?? fail('moments add <name> --is "<what it is>"'), is: o.is, words: list(o.words) }))); } catch (e) { fail((e as Error).message); }
    } else if (args[0]) console.log(formatMoment(momentNamed(args[0]) ?? fail(`no moment "${args[0]}": they are ${loadMoments().map((m) => m.name).join(", ")}`)));
    else if (o.json) console.log(JSON.stringify(loadMoments(), null, 2));
    else for (const m of loadMoments()) console.log(`${m.name.padEnd(12)} ${m.is}`);
    break;
  }
  case "flows": {
    const places = each().length ? each().map((p) => ({ name: `${projectName(root)} ${p.name}`, root: p.root })) : [{ name: [projectName(root), platformOf(root)].filter(Boolean).join(" "), root }];
    const all = places.map((p) => ({ name: p.name, flows: flows(p.root) }));
    if (o.json) console.log(JSON.stringify(all.length === 1 ? all[0]!.flows : Object.fromEntries(all.map((a) => [a.name, a.flows])), null, 2));
    else console.log(all.map((a) => formatFlows(a.flows, a.name)).join("\n\n"));
    process.exit(all.some((a) => a.flows.missing.length || a.flows.stub.length) ? 1 : 0);
  }
  case "edit": {
    const id = args[0] ?? fail("edit <id or topic> [--says ..] [--topic ..] [--why ..] [--instead ..] [--strength hard|strong|lean] [--see ..] [--tags ..]");
    if (o.strength && !["hard", "strong", "lean"].includes(o.strength)) fail("--strength is hard, strong or lean");
    const many = (s?: string) => (s === undefined ? undefined : list(s) ?? []);
    const change = { says: o.says, topic: o.topic, why: o.why, instead: o.instead, strength: o.strength as Strength | undefined, see: many(o.see), tags: many(o.tags), side: side(o.side), moment: o.moment, serves: many(o.serves) } satisfies Edit;
    if (Object.values(change).every((v) => v === undefined)) fail("edit changes something: --says, --topic, --why, --instead, --strength, --see, --tags, --side, --moment or --serves");
    try {
      if (!/^p-/.test(id)) {
        // a topic: every pref on it, wherever it is kept; its wording and reason are each pref's own
        if (o.says !== undefined || o.why !== undefined || o.instead !== undefined) fail(`"${id}" is a topic, and --says, --why and --instead belong to one pref: name it by id`);
        const r = editTopic(id, change, root);
        if (o.json) { console.log(JSON.stringify(r, null, 2)); break; }
        for (const p of r.prefs) console.log(prefLine(p));
        for (const p of r.promoted) console.log(`now ${p.scope === "type" ? `taste for every ${p.type}` : "global taste"}: ${p.id} "${p.says}" (agreed in ${p.from?.join(", ")}); gusteau demote ${p.id} undoes it`);
        break;
      }
      const r = editPref(id, change, root);
      if (o.json) { console.log(JSON.stringify(r, null, 2)); break; }
      console.log(prefLine(r.pref));
      for (const p of r.shared) console.log(`now taste for every platform: ${p.id} "${p.says}" (agreed on ${p.from?.join(", ")})`);
      for (const p of r.promoted) console.log(`now ${p.scope === "type" ? `taste for every ${p.type}` : "global taste"}: ${p.id} "${p.says}" (agreed in ${p.from?.join(", ")}); gusteau demote ${p.id} undoes it`);
    } catch (e) { fail((e as Error).message); }
    break;
  }
  case "forget": {
    const id = args[0] ?? fail("forget <id>: a pref (gusteau prefs) or a rejection (gusteau rejections)");
    try {
      const rej = id.startsWith("r-") ? forgetRejection(id, root) : null;
      if (rej) { console.log(`forgot ${rej.id}: ${rej.tried}`); break; }
      const r = forgetPref(id, root);
      console.log(`forgot ${r.pref.id}: ${r.pref.says}`);
      for (const p of r.restored) console.log(`  back in the brief: ${p.id} "${p.says}" (it had been replaced by ${id})`);
    } catch (e) { fail((e as Error).message); }
    break;
  }
  case "replace": {
    if (args.length !== 2) fail("replace <old id> <newer id>");
    try {
      const r = replacePref(args[0]!, args[1]!, root);
      console.log(r.old.status === "superseded" ? `replaced ${r.old.id} "${r.old.says}" with ${r.next.id} "${r.next.says}"` : `${r.next.id} is an exception to ${r.old.id} here; ${r.old.id} stays for the projects that hold it`);
    } catch (e) { fail((e as Error).message); }
    break;
  }
  case "candidates":
    for (const c of globalCandidates()) console.log(`${c.prefs[0]!.id}  ${c.says}  (${c.projects.join(", ")})`);
    break;
  case "promote": {
    const p = promote(args.join(" ") || fail("promote <id or text>"));
    console.log(p ? `promoted ${p.id}: ${p.says}` : "no candidate or demoted pref by that id or text");
    break;
  }
  case "demote": {
    const p = demote(args.join(" ") || fail("demote <id>"));
    console.log(p ? `demoted ${p.id}: ${p.says}; the projects keep their own` : "no global pref by that id or text");
    break;
  }
  case "review": {
    const [sub, item, ...rest] = args;
    if (sub === "show") {
      const i = showItem(item ?? fail("review show <item>"), root);
      if (!i) fail(`no item ${item} in ${reviewPath(root)}`);
      console.log(o.json ? JSON.stringify(i, null, 2) : [`${item}  ${i!.verdict ?? "no verdict"}`, ...i!.thread.map((m) => `- ${m.author} ${localTime(m.at)}: ${m.text}${m.images?.length ? `  (pictures: ${m.images.join(", ")})` : ""}`)].join("\n"));
    } else if (sub === "reply") {
      const text = rest.join(" ") || fail('review reply <item> "<text>"');
      const i = reply(item!, text, root, list(o.applied));
      console.log(`answered ${item} (${i.thread.length} in its thread)`);
    } else if (sub) fail("review, review show <item>, or review reply <item> \"<text>\"");
    else {
      // a product with platforms: each platform's sheet, and the product's own if it has one
      const places = [...(each().length && !existsSync(reviewPath(root)) ? [] : [{ name: "", root }]), ...each()];
      const boxes = places.map((p) => ({ name: p.name, box: inbox(p.root) }));
      if (o.json) console.log(JSON.stringify(boxes.length === 1 ? boxes[0]!.box : Object.fromEntries(boxes.map((b) => [b.name || "product", b.box])), null, 2));
      else console.log(boxes.map((b) => (places.length > 1 || b.name ? `# ${b.name || "product"}\n` : "") + formatInbox(b.box)).join("\n\n"));
    }
    break;
  }
  case "sheet": {
    const [sub] = args;
    if (o.help || !sub) {
      process.stdout.write(`gusteau sheet: the design sheet, the app's own page with every piece of it

  gusteau sheet init [--stack next|vite|react-bun|html|swiftui] [--dir <folder>] [--force]
      write the sheet for the app's stack (read from package.json, or an Xcode project), its review endpoint
      and review file, and say what is left to wire
  gusteau sheet audit [--json]
      every component, page and icon in the code, and which the sheet doesn't show yet; exit 1 until it shows all
  gusteau sheet template [<stack>]
      print a fresh sheet's page, to take a part of it into one already made
  gusteau sheet serve [--port 4747] [--host 127.0.0.1]
      serve the review endpoint (and an HTML sheet); --host 0.0.0.0 lets a sheet on a real phone reach it

  --platform <name> works on one of a product's platforms.
`);
      break;
    }
    if (sub === "template") {
      const stack = args[1] ?? o.stack ?? "react-bun";
      if (!STACKS.includes(stack as Stack)) fail(`sheet template takes one of ${STACKS.join(", ")}`);
      process.stdout.write(sheetTemplate(stack as Stack));
    } else if (sub === "init") {
      if (o.stack && !STACKS.includes(o.stack as Stack)) fail(`--stack is one of ${STACKS.join(", ")}`);
      const r = (() => {
        try { return initSheet(root, { stack: o.stack as Stack | undefined, dir: o.dir, force: o.force }); } catch (e) { return fail((e as Error).message); }
      })();
      for (const f of r.wrote) console.log(`wrote ${relative(process.cwd(), f) || f}`);
      for (const f of r.kept) console.log(`kept ${relative(process.cwd(), f) || f} (--force replaces it)`);
      console.log(`sheet ${relative(process.cwd(), r.sheet)} (${r.stack})\nreview ${relative(process.cwd(), r.review)}\n\nnext:\n${r.next.map((n) => `  - ${n}`).join("\n")}`);
    } else if (sub === "audit") {
      // a product with platforms: each platform's sheet
      const places = each().length ? each().map((p) => ({ name: `${projectName(root)} ${p.name}`, root: p.root })) : [{ name: [projectName(root), platformOf(root)].filter(Boolean).join(" "), root }];
      const audits = places.map((p) => ({ name: p.name, audit: audit(p.root) }));
      if (o.json) console.log(JSON.stringify(audits.length === 1 ? audits[0]!.audit : Object.fromEntries(audits.map((a) => [a.name, a.audit])), null, 2));
      else console.log(audits.map((a) => formatAudit(a.audit, a.name)).join("\n\n"));
      if (audits.some((a) => a.audit.pieces.length && (!a.audit.sheet.length || a.audit.missing.length || a.audit.noNote.length || a.audit.duplicate.length))) process.exit(1);
    } else if (sub === "serve") {
      const s = serveSheet(root, o.port ? Number(o.port) : undefined, o.host);
      console.log(`serving the design sheet and its review at ${s.url}${o.host && !/^(127\.|localhost|::1)/.test(o.host) ? " (open to the network: anyone on it can read and add notes)" : ""}`);
      await new Promise(() => {});
    } else fail("sheet init | sheet audit | sheet serve | sheet template");
    break;
  }
  case "ref": {
    if (args[0] === "template") { process.stdout.write(refTemplate()); break; }
    if (args[0] === "save") {
      const [, name, file] = args;
      if (!name || !file) fail("ref save <name> <file>");
      console.log(`saved ${saveRef(name!, readFileSync(file!, "utf8"))}`);
      break;
    }
    const text = lookupRef(args.join(" ") || fail("ref <name>"));
    if (text) process.stdout.write(text); else { console.log("not found"); process.exit(1); }
    break;
  }
  case "component":
    // retired: mycelium keeps the components (their code, and where each sits on the design sheet)
    fail("the component library moved to mycelium: myc search <words>, myc add <slug> <file#Symbol> --level <level>, myc sheet");
  case "primer": {
    const text = primer(args[0] ?? "");
    if (text) process.stdout.write(text); else fail(`primers: ${Object.keys(PRIMERS).join(", ")}`);
    break;
  }
  case "agents": process.stdout.write(AGENTS_SNIPPET); break;
  case "mcp": await import("./mcp").then((m) => m.serve()); break;
  default: process.stdout.write(USAGE); if (cmd && !o.help) process.exit(2);
}
