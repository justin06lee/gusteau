import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import pkg from "../package.json";
import { compileBrief } from "./core/brief";
import { check } from "./core/check";
import { exportTokens } from "./core/export";
import { taste } from "./core/taste";
import { loadTokens } from "./core/tokens";
import { initProject } from "./core/init";
import { KINDS } from "./core/kind";
import { demote, editPref, editTopic, effectivePrefs, forgetPref, isActive, loadPrefs, looksElsewhere, observe, promote, replacePref } from "./core/prefs";
import { formatInbox, inbox, reply, showItem } from "./core/review";
import { initSheet, STACKS } from "./core/sheet";
import { addPlatform } from "./core/platform";
import { FORMS, platformOf, platformRoots, projectByName, projectName, resolveRoot, tasteRoot } from "./core/project";
import { keepLike, listProjects, PARTS, tasteOf } from "./core/like";
import { mine } from "./core/mine";
import { loadTypes, saveType, setType, typeOf } from "./core/types";
import { audit, formatAudit } from "./core/audit";
import { flows, formatFlows } from "./core/flows";
import { formatMoment, mapJson, SIDES, uxMap } from "./core/ux";
import { loadMoments, momentNamed, saveMoment } from "./core/moments";
import { addRejection, forgetRejection } from "./core/rejections";
import { primer } from "./core/primers";
import { lookupRef, refTemplate, saveRef } from "./core/refs";

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const root = z.string().optional().describe("Project root; defaults to the working directory");
const platform = z.string().optional().describe("One of the product's platforms (web, desktop, mobile…), each with its own tokens, sheet and library");
const side = z.enum(SIDES as ["ux", "ui", "work"]).optional().describe("What it is about: ux (how it works: what happens, when, what it asks), ui (how it looks), work (how to work with the user)");
const moment = z.string().optional().describe("For ux: the moment it is about (`moments` lists them): wait, fail, undo, respond…");
const serves = z.array(z.string()).optional().describe("For ui: the behaviour this look carries, by the ux pref's topic or id, or a whole moment by name");
/** The folder a call works in: the project, or one of its platforms. */
const at = (a: { root?: string; platform?: string; project?: string }) => resolveRoot(a.project ? projectByName(a.project) : a.root ?? process.cwd(), a.platform);
/** The same for a tool that reads or writes taste, which for a folder gusteau isn't set up in is kept in its home. */
const kept = (a: Parameters<typeof at>[0]) => tasteRoot(at(a));
const project = z.string().optional().describe("A project by the name the user calls it, from anywhere; taste for one gusteau isn't set up in is kept in gusteau's home");

export function server(): McpServer {
  const s = new McpServer({ name: "gusteau", version: pkg.version });

  s.registerTool("brief", { description: "The design brief for this project: the user's taste, this project's prefs and tokens, what was turned down, and limits.", inputSchema: { root, platform, like: z.array(z.string()).optional().describe("Other projects of the user's to draw on this once, by name") } },
    async (a) => text(compileBrief(kept(a), { like: a.like })));
  s.registerTool("check", { description: "What's off in the code and the component library, worst first. Fix the top item and run it again until it passes.", inputSchema: { root, platform, tokens: z.string().optional().describe("Token file, if not .gusteau/tokens.json") } },
    async (a) => text(JSON.stringify(await check({ root: at(a), tokens: a.tokens }), null, 2)));
  s.registerTool("taste", { description: "Render a page (file or URL) and measure it against the user's preferences and the rules a value lint can't see: filled actions, accent use, all caps, '!', whitespace, contrast, line length.", inputSchema: { root, platform, target: z.string().describe("HTML file or URL"), width: z.number().optional() } },
    async (a) => text(JSON.stringify(await taste(a.target, { root: at(a), width: a.width }), null, 2)));
  s.registerTool("export", { description: "The tokens as CSS custom properties or a TS module, for code to import instead of writing raw values.", inputSchema: { root, platform, format: z.enum(["css", "ts"]).optional() } },
    async (a) => { const t = loadTokens(at(a)); return text(t ? exportTokens(t, a.format ?? "css") : "no tokens yet: run init"); });
  s.registerTool("init", { description: "Set up a project's design sheet from what the user is building.", inputSchema: { root, platform, request: z.string(), name: z.string().optional(), type: z.string().optional().describe("What it is, in the user's types (`types` lists them); read from the request if left out"), like: z.string().optional().describe("Another of the user's projects to start from: its colors, fonts, corners and motion"), kind: z.enum(KINDS).optional().describe("product, marketing or terminal; read from the request if left out"), force: z.boolean().optional() } },
    async (a) => { try { return text(JSON.stringify(initProject(at(a), a.request, { name: a.name, force: a.force, kind: a.kind, type: a.type, like: a.like }), null, 2)); } catch (e) { return text((e as Error).message); } });
  s.registerTool("types", { description: "The user's types of thing they make (website, app, harness…), each with what it is. Taste is kept per type as well as per project and globally.", inputSchema: {} },
    async () => text(JSON.stringify(loadTypes(), null, 2)));
  s.registerTool("type_set", { description: "Say what this project is, in the user's types, so that type's taste applies to it. With `is`, adds the type first (a new type of the user's own).", inputSchema: { root, platform, project, name: z.string(), is: z.string().optional().describe("What the type is, in a line, when adding a new one") } },
    async (a) => { try { if (a.is) saveType({ name: a.name, is: a.is }); return text(JSON.stringify({ type: setType(a.name, kept(a)).name, now: typeOf(kept(a)) })); } catch (e) { return text((e as Error).message); } });
  s.registerTool("projects", { description: "Every project gusteau keeps taste for, by the name the user calls it, with its type and how much taste it holds.", inputSchema: {} },
    async () => text(JSON.stringify(listProjects(), null, 2)));
  s.registerTool("like", { description: "Another of the user's projects' whole taste, by name (`atlas`, or one platform: `atlas:desktop`): what it is, its tokens, what the user said of it, what they turned down, and where its code and design sheet are. Use when the user says \"like <project>\". `keep` puts it in this project's brief from now on.", inputSchema: { root, platform, ref: z.string(), only: z.array(z.enum(PARTS)).optional(), keep: z.boolean().optional() } },
    async (a) => { try { if (a.keep) keepLike(a.ref, at(a)); return text(tasteOf(a.ref, a.only) ?? `no project "${a.ref}"; known: ${listProjects().map((p) => p.name).join(", ")}`); } catch (e) { return text((e as Error).message); } });
  s.registerTool("map", { description: "How things should work here, by moment, each behaviour with the look that carries it in this project: what the user wants to happen, and what kind of UI it happens in. `gaps`: moments nothing is settled for, behaviours with no look kept yet, and looks for a behaviour nothing keeps. `elsewhere`: for a behaviour with no look here, the looks the user's other projects have for it.", inputSchema: { root, platform, project } },
    async (a) => { const held = Object.values(effectivePrefs(kept(a))).flat(); const map = uxMap(held); return text(mapJson(map, held, looksElsewhere(map, kept(a)))); });
  s.registerTool("moments", { description: "The moments of using a thing (starting, finding, waiting, failing, undoing…). With a name: what a design has to answer there, and the UI that usually carries it, for where the user's own taste says nothing. With `is`, adds a moment of the user's own.", inputSchema: { name: z.string().optional(), is: z.string().optional() } },
    async (a) => { try { if (a.name && a.is) return text(formatMoment(saveMoment({ name: a.name, is: a.is }))); const m = momentNamed(a.name); return text(a.name ? (m ? formatMoment(m) : `no moment "${a.name}": ${loadMoments().map((x) => x.name).join(", ")}`) : loadMoments().map((x) => `${x.name}: ${x.is}`).join("\n")); } catch (e) { return text((e as Error).message); } });
  s.registerTool("flows", { description: "How the front end works, read from its code: every piece something is done with (a form, a removal, something that loads), which of them no flow on the design sheet walks through yet, and what their code doesn't say (what shows when it fails, whether it can be taken back).", inputSchema: { root, platform } },
    async (a) => text(formatFlows(flows(at(a)), [projectName(at(a)), platformOf(at(a))].filter(Boolean).join(" "))));
  s.registerTool("mine", { description: "Gather every prompt the user wrote to a coding agent on this machine (Claude Code, Codex, Grok, OpenCode, Gemini CLI), cleaned and grouped by project, into files to read their taste out of. Returns where the files are. Read them and record what they show with `learn` (project, at, quote).", inputSchema: { since: z.string().optional().describe("Only prompts from this day on, YYYY-MM-DD"), all: z.boolean().optional().describe("Every prompt, not only the ones about how things look and work"), projects: z.array(z.string()).optional(), about: z.enum(["ux", "ui"]).optional().describe("Only the ones about how things work, or about how they look"), me: z.array(z.string()).optional().describe("The user's own name or names: a prompt that speaks of them by name was written by another agent, and is marked (relayed). Remembered once given") } },
    async (a) => { const r = mine(a); return text(JSON.stringify({ dir: r.dir, read: r.read, kept: r.prompts.length, bySource: r.bySource, files: r.files }, null, 2)); });
  s.registerTool("ref_lookup", { description: "The saved design sheet for a named company or product, or 'not found'.", inputSchema: { name: z.string() } },
    async (a) => text(lookupRef(a.name) ?? "not found"));
  s.registerTool("ref_template", { description: "The outline for a new reference sheet.", inputSchema: {} },
    async () => text(refTemplate()));
  s.registerTool("ref_save", { description: "Save a reference sheet written from the template.", inputSchema: { name: z.string(), sheet: z.string() } },
    async (a) => text(`saved ${saveRef(a.name, a.sheet)}`));
  s.registerTool("learn", {
    description: "Record the user's taste from what they said, as evidence: `says` in their words, with the sheet `item` and their `quote`. Or add to a kept pref (`supports`), record them going against one (`against`), or a change of mind (`replaces`: always pass it when the user goes back on a pref already kept, or the old one stays in the brief). Returns similar prefs (add to one with `supports` instead of duplicating), `conflicts` (active prefs this may contradict: if the user changed their mind, `replace` them) and anything that became, or stopped being, global taste.",
    inputSchema: {
      root, platform, project, says: z.string().optional(), why: z.string().optional(), instead: z.string().optional(),
      topic: z.string().optional().describe("area.idea, shared across projects: buttons.ghost, motion.no-snap"),
      item: z.string().optional().describe("The design sheet item it was said on"), quote: z.string().optional().describe("What the user wrote"),
      scope: z.enum(["platform", "project", "type", "global"]).optional().describe("Where it holds: this platform, this project, everything of a type, or everywhere. Left out: the project, unless the words say everywhere"),
      type: z.string().optional().describe("For scope type: the type, when it isn't this project's"),
      strength: z.enum(["hard", "strong", "lean"]).optional(), tags: z.array(z.string()).optional(),
      at: z.string().optional().describe("The day the user said it, YYYY-MM-DD, for taste read from old conversations"),
      see: z.array(z.string()).optional().describe("Where it is done right: files or sheet items, as project:path"),
      side, moment, serves,
      supports: z.string().optional(), against: z.string().optional(), replaces: z.string().optional(),
    },
  }, async ({ root: r, platform: pl, project: pr, ...o }) => {
    try { return text(JSON.stringify(observe({ ...o, source: o.item || o.quote ? "review" : "manual" }, kept({ root: r, platform: pl, project: pr })), null, 2)); }
    catch (e) { return text((e as Error).message); }
  });
  s.registerTool("replace", { description: "A change of mind recorded after the fact: the kept pref `old` is replaced by the newer kept pref `next` and leaves the brief. Use it when `learn` was run without `replaces` and left a contradicted pref active.", inputSchema: { root, platform, old: z.string(), next: z.string() } },
    async (a) => { try { return text(JSON.stringify(replacePref(a.old, a.next, kept(a)), null, 2)); } catch (e) { return text((e as Error).message); } });
  s.registerTool("edit", { description: "Put a kept pref right by id: its wording (`says`), `topic`, `why`, `instead`, `strength`, `see`. Its evidence stays, and a reworded pref still counts the projects that said it the old way. An empty string takes a field away. A topic in place of the id changes every pref on it, in every project and level (its side, moment, what it serves, its name). Use it to reword taste that moved up to a type or to global into a general statement, or to give a pref the topic other projects use.", inputSchema: { root, platform, project, id: z.string(), says: z.string().optional(), topic: z.string().optional(), why: z.string().optional(), instead: z.string().optional(), strength: z.enum(["hard", "strong", "lean"]).optional(), see: z.array(z.string()).optional(), tags: z.array(z.string()).optional(), side, moment, serves } },
    async ({ root: r, platform: pl, project: pr, id, ...e }) => { try { const to = kept({ root: r, platform: pl, project: pr }); return text(JSON.stringify(/^p-/.test(id) ? editPref(id, e, to) : editTopic(id, e, to), null, 2)); } catch (e) { return text((e as Error).message); } });
  s.registerTool("forget", { description: "Take away a pref or rejection recorded by mistake, by id. Not for a change of mind (that is `replace`, or `learn` with `replaces`), which keeps the history. What the forgotten pref had replaced comes back.", inputSchema: { root, platform, project, id: z.string() } },
    async (a) => { try { const at_ = kept(a); const rej = a.id.startsWith("r-") ? forgetRejection(a.id, at_) : null; return text(JSON.stringify(rej ? { rejection: rej } : forgetPref(a.id, at_), null, 2)); } catch (e) { return text((e as Error).message); } });
  s.registerTool("prefs", { description: "The taste kept for this project and globally, with strength and evidence.", inputSchema: { root, platform, project, all: z.boolean().optional().describe("Include superseded and demoted ones") } },
    async (a) => text(JSON.stringify(([...(platformOf(kept(a)) ? ["platform" as const] : []), "project", "type", "global"] as const).flatMap((sc) => loadPrefs(sc, kept(a)).filter((p) => a.all || isActive(p))), null, 2)));
  s.registerTool("demote", { description: "Take a pref out of the user's global taste (undo a promotion); projects keep their own.", inputSchema: { id: z.string() } },
    async (a) => text(JSON.stringify(demote(a.id))));
  s.registerTool("promote", { description: "Make taste global by hand: a candidate held in 2+ projects, or a demoted pref brought back.", inputSchema: { id: z.string() } },
    async (a) => text(JSON.stringify(promote(a.id))));
  s.registerTool("review", { description: "What changed on the design sheet since the last look: the user's notes after Claude's last reply, and new verdicts. Approvals and praise confirm the prefs the item was changed for.", inputSchema: { root, platform } },
    async (a) => text(formatInbox(inbox(at(a)))));
  s.registerTool("review_show", { description: "One design sheet item's verdict and whole thread.", inputSchema: { root, platform, item: z.string() } },
    async (a) => text(JSON.stringify(showItem(a.item, at(a)), null, 2)));
  s.registerTool("review_reply", {
    description: "Answer a design sheet item's thread as Claude: what changed, and anything invented. `applied` names the prefs the change was made for, so the user's approval confirms them.",
    inputSchema: { root, platform, item: z.string(), text: z.string(), applied: z.array(z.string()).optional() },
  }, async (a) => text(JSON.stringify(reply(a.item, a.text, at(a), a.applied ?? []))));
  s.registerTool("sheet_init", { description: "Write the project's design sheet, the app's own page: for its stack (a Next route, a Vite dev-server page, a React page for a Bun server, or one HTML file), with its review endpoint and review file. The stack is read from package.json when left out.", inputSchema: { root, platform, stack: z.enum(STACKS).optional(), dir: z.string().optional(), force: z.boolean().optional() } },
    async (a) => { try { return text(JSON.stringify(initSheet(at(a), { stack: a.stack, dir: a.dir, force: a.force }), null, 2)); } catch (e) { return text((e as Error).message); } });
  s.registerTool("sheet_audit", { description: "Every component, page and icon the front end's code has, and which of them its design sheet doesn't show yet, by the level each likely sits at. A sheet is done when this lists nothing.", inputSchema: { root, platform } },
    async (a) => text(formatAudit(audit(at(a)), [projectName(at(a)), platformOf(at(a))].filter(Boolean).join(" "))));
  s.registerTool("reject", {
    description: "Record something the user tried and turned down, in their words, with what they chose instead.",
    inputSchema: { root, platform, project, tried: z.string(), said: z.string().optional(), instead: z.string().optional(), scope: z.enum(["project", "type", "global"]).optional(), type: z.string().optional() },
  }, async (a) => { try { return text(JSON.stringify(addRejection({ tried: a.tried, said: a.said, instead: a.instead, scope: a.scope ?? (a.type ? "type" : "project"), type: a.type, source: "manual" }, kept(a)))); } catch (e) { return text((e as Error).message); } });
  s.registerTool("primer", { description: "A short design primer: elements, principles, typography, color, layout, ux.", inputSchema: { name: z.string() } },
    async (a) => text(primer(a.name) ?? "not found"));
  s.registerTool("platform_add", {
    description: "Give the product a platform (a website, desktop app, mobile app) with its own tokens, design sheet, review and library: the product's brand at the scale its form calls for. Never merge platforms into one sheet.",
    inputSchema: { root, name: z.string(), dir: z.string().optional(), form: z.enum(FORMS).optional(), code: z.array(z.string()).optional().describe("Folders its code is in, if not its own folder") },
  }, async (a) => {
    try { return text(JSON.stringify(addPlatform(a.root ?? process.cwd(), a.name, { dir: a.dir, form: a.form, code: a.code }), null, 2)); }
    catch (e) { return text((e as Error).message); }
  });
  s.registerTool("platform_list", { description: "The product's platforms, each with its form and folder.", inputSchema: { root } },
    async (a) => text(JSON.stringify(platformRoots(a.root ?? process.cwd()), null, 2)));
  return s;
}

export async function serve() {
  await server().connect(new StdioServerTransport());
}
