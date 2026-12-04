import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { compileBrief } from "./core/brief";
import { check } from "./core/check";
import { exportTokens } from "./core/export";
import { taste } from "./core/taste";
import { loadTokens } from "./core/tokens";
import { addComponent, LEVELS, searchComponents } from "./core/components";
import { initProject } from "./core/init";
import { KINDS } from "./core/kind";
import { demote, isActive, loadPrefs, observe, promote } from "./core/prefs";
import { formatInbox, inbox, reply, showItem } from "./core/review";
import { initSheet, STACKS } from "./core/sheet";
import { addRejection } from "./core/rejections";
import { primer } from "./core/primers";
import { lookupRef, refTemplate, saveRef } from "./core/refs";

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const root = z.string().optional().describe("Project root; defaults to the working directory");

export function server(): McpServer {
  const s = new McpServer({ name: "gusteau", version: "0.2.0" });

  s.registerTool("brief", { description: "The design brief for this project: the user's taste, this project's prefs and tokens, what was turned down, and limits.", inputSchema: { root } },
    async (a) => text(compileBrief(a.root)));
  s.registerTool("check", { description: "What's off in the code and the component library, worst first. Fix the top item and run it again until it passes.", inputSchema: { root, tokens: z.string().optional().describe("Token file, if not .gusteau/tokens.json") } },
    async (a) => text(JSON.stringify(await check({ root: a.root, tokens: a.tokens }), null, 2)));
  s.registerTool("taste", { description: "Render a page (file or URL) and measure it against the user's preferences and the rules a value lint can't see: filled actions, accent use, all caps, '!', whitespace, contrast, line length.", inputSchema: { root, target: z.string().describe("HTML file or URL"), width: z.number().optional() } },
    async (a) => text(JSON.stringify(await taste(a.target, { root: a.root, width: a.width }), null, 2)));
  s.registerTool("export", { description: "The tokens as CSS custom properties or a TS module, for code to import instead of writing raw values.", inputSchema: { root, format: z.enum(["css", "ts"]).optional() } },
    async (a) => { const t = loadTokens(a.root); return text(t ? exportTokens(t, a.format ?? "css") : "no tokens yet: run init"); });
  s.registerTool("init", { description: "Set up a project's design sheet from what the user is building.", inputSchema: { root, request: z.string(), name: z.string().optional(), kind: z.enum(KINDS).optional().describe("product, marketing or terminal; read from the request if left out"), force: z.boolean().optional() } },
    async (a) => text(JSON.stringify(initProject(a.root ?? process.cwd(), a.request, { name: a.name, force: a.force, kind: a.kind }).tokens, null, 2)));
  s.registerTool("ref_lookup", { description: "The saved design sheet for a named company or product, or 'not found'.", inputSchema: { name: z.string() } },
    async (a) => text(lookupRef(a.name) ?? "not found"));
  s.registerTool("ref_template", { description: "The outline for a new reference sheet.", inputSchema: {} },
    async () => text(refTemplate()));
  s.registerTool("ref_save", { description: "Save a reference sheet written from the template.", inputSchema: { name: z.string(), sheet: z.string() } },
    async (a) => text(`saved ${saveRef(a.name, a.sheet)}`));
  s.registerTool("learn", {
    description: "Record the user's taste from what they said, as evidence: `says` in their words, with the sheet `item` and their `quote`. Or add to a kept pref (`supports`), record them going against one (`against`), or a change of mind (`replaces`). Returns similar prefs (add to one with `supports` instead of duplicating) and anything that became, or stopped being, global taste.",
    inputSchema: {
      root, says: z.string().optional(), why: z.string().optional(), instead: z.string().optional(),
      topic: z.string().optional().describe("area.idea, shared across projects: buttons.ghost, motion.no-snap"),
      item: z.string().optional().describe("The design sheet item it was said on"), quote: z.string().optional().describe("What the user wrote"),
      scope: z.enum(["project", "global"]).optional(), strength: z.enum(["hard", "strong", "lean"]).optional(), tags: z.array(z.string()).optional(),
      supports: z.string().optional(), against: z.string().optional(), replaces: z.string().optional(),
    },
  }, async ({ root: r, ...o }) => {
    try { return text(JSON.stringify(observe({ ...o, source: o.item || o.quote ? "review" : "manual" }, r ?? process.cwd()), null, 2)); }
    catch (e) { return text((e as Error).message); }
  });
  s.registerTool("prefs", { description: "The taste kept for this project and globally, with strength and evidence.", inputSchema: { root, all: z.boolean().optional().describe("Include superseded and demoted ones") } },
    async (a) => text(JSON.stringify((["global", "project"] as const).flatMap((sc) => loadPrefs(sc, a.root).filter((p) => a.all || isActive(p))), null, 2)));
  s.registerTool("demote", { description: "Take a pref out of the user's global taste (undo a promotion); projects keep their own.", inputSchema: { id: z.string() } },
    async (a) => text(JSON.stringify(demote(a.id))));
  s.registerTool("promote", { description: "Make taste global by hand: a candidate held in 2+ projects, or a demoted pref brought back.", inputSchema: { id: z.string() } },
    async (a) => text(JSON.stringify(promote(a.id))));
  s.registerTool("review", { description: "What changed on the design sheet since the last look: the user's notes after Claude's last reply, and new verdicts. Approvals and praise confirm the prefs the item was changed for.", inputSchema: { root } },
    async (a) => text(formatInbox(inbox(a.root ?? process.cwd()))));
  s.registerTool("review_show", { description: "One design sheet item's verdict and whole thread.", inputSchema: { root, item: z.string() } },
    async (a) => text(JSON.stringify(showItem(a.item, a.root), null, 2)));
  s.registerTool("review_reply", {
    description: "Answer a design sheet item's thread as Claude: what changed, and anything invented. `applied` names the prefs the change was made for, so the user's approval confirms them.",
    inputSchema: { root, item: z.string(), text: z.string(), applied: z.array(z.string()).optional() },
  }, async (a) => text(JSON.stringify(reply(a.item, a.text, a.root ?? process.cwd(), a.applied ?? []))));
  s.registerTool("sheet_init", { description: "Write the project's design sheet (a React page or one HTML file), its review endpoint and review file.", inputSchema: { root, stack: z.enum(STACKS).optional(), dir: z.string().optional(), force: z.boolean().optional() } },
    async (a) => text(JSON.stringify(initSheet(a.root ?? process.cwd(), { stack: a.stack, dir: a.dir, force: a.force }), null, 2)));
  s.registerTool("reject", {
    description: "Record something the user tried and turned down, in their words, with what they chose instead.",
    inputSchema: { root, tried: z.string(), said: z.string().optional(), instead: z.string().optional(), scope: z.enum(["project", "global"]).optional() },
  }, async (a) => text(JSON.stringify(addRejection({ tried: a.tried, said: a.said, instead: a.instead, scope: a.scope ?? "project", source: "manual" }, a.root))));
  s.registerTool("component_search", { description: "Find pieces already in this project's component library.", inputSchema: { root, query: z.string(), level: z.enum(LEVELS).optional() } },
    async (a) => text(JSON.stringify(searchComponents(a.query, a.root, a.level), null, 2)));
  s.registerTool("component_add", {
    description: "Record a reusable piece in the component library.",
    inputSchema: { root, name: z.string(), level: z.enum(LEVELS), role: z.string().optional(), uses: z.array(z.string()).optional(), tokens: z.record(z.string(), z.string()).optional(), files: z.array(z.string()).optional(), notes: z.string().optional() },
  }, async ({ root: r, ...c }) => text(JSON.stringify(addComponent(c, r))));
  s.registerTool("primer", { description: "A short design primer: elements, principles, typography, color, layout, ux.", inputSchema: { name: z.string() } },
    async (a) => text(primer(a.name) ?? "not found"));
  return s;
}

export async function serve() {
  await server().connect(new StdioServerTransport());
}
