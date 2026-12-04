import { existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import type { Component } from "./components";
import { exportTokens, fontsCss } from "./export";
import { loadProject, platformOf, platformRoots, projectName, reviewPath, saveProject } from "./project";
import { handleReview } from "./review-handler";
import { readText, writeJson, writeText } from "./store";
import { loadTokens, type Failure } from "./tokens";
import designTsx from "../../templates/sheet/Design.tsx.tmpl" with { type: "text" };
import sheetHtml from "../../templates/sheet/sheet.html" with { type: "text" };
import sheetCss from "../../templates/sheet/sheet.css" with { type: "text" };
// a copy of ./review-handler.ts, which the bundler can't also take as text; a test keeps the two the same
import handlerSource from "../../templates/sheet/review-handler.ts.tmpl" with { type: "text" };

export const STACKS = ["react-bun", "html"] as const;
export type Stack = (typeof STACKS)[number];

export type SheetInit = { sheet: string; review: string; wrote: string[]; kept: string[] };

/**
 * Write a project's design sheet: the page (a React component to route at /design, or one HTML file), its
 * frame's stylesheet, the review endpoint, and an empty review file; and note in project.yaml where they are.
 * Files already there are kept unless `force`.
 */
export function initSheet(root = process.cwd(), opts: { stack?: Stack; dir?: string; force?: boolean } = {}): SheetInit {
  root = resolve(root);
  const stack = opts.stack ?? "react-bun";
  const dir = resolve(root, opts.dir ?? "design");
  // a platform's sheet is named for it: "Quill mobile"
  const name = [projectName(root), platformOf(root)].filter(Boolean).join(" ");
  if (!platformOf(root) && platformRoots(root).length) throw new Error(`this product has platforms (${platformRoots(root).map((p) => p.name).join(", ")}); each gets its own sheet: pass --platform <name>`);
  const tokens = loadTokens(root);
  const files: [string, string][] = [
    ...(stack === "react-bun"
      ? [["Design.tsx", designTsx], ["review-handler.ts", handlerSource]] as [string, string][]
      : [["sheet.html", sheetHtml as unknown as string]] as [string, string][]),
    ["sheet.css", sheetCss],
    ...(tokens ? [["tokens.css", exportTokens(tokens, "css")], ["fonts.css", fontsCss(tokens.font)]] as [string, string][] : []),
  ];
  const wrote: string[] = [], kept: string[] = [];
  for (const [file, text] of files) {
    const path = join(dir, file);
    if (existsSync(path) && !opts.force) { kept.push(path); continue; }
    writeText(path, text.replaceAll("__NAME__", name));
    wrote.push(path);
  }
  const set = loadProject(root);
  const review = set.review ? resolve(root, set.review) : join(dir, "review.json");
  if (!existsSync(review)) { writeJson(review, { items: {} }); wrote.push(review); }
  const sheet = join(dir, stack === "react-bun" ? "Design.tsx" : "sheet.html");
  saveProject({ review: relative(root, review), sheet: relative(root, sheet) }, root);
  return { sheet, review, wrote, kept };
}

export function sheetFiles(root = process.cwd()): string[] {
  const s = loadProject(root).sheet;
  return (Array.isArray(s) ? s : s ? [s] : []).map((p) => resolve(root, p));
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Library components the sheet has no item for, by slug (an item's id is the slug, or the slug after one word: `molecules-file-row`). */
export function sheetFailures(components: Component[], root = process.cwd()): Failure[] {
  const files = sheetFiles(root);
  if (!files.length) return [];
  const where = relative(root, files[0]!);
  const text = files.map((f) => readText(f) ?? "").join("\n");
  if (!text.trim()) return [{ severity: 1, rule: "sheet.coverage", where, message: "the design sheet is missing", fix: "gusteau sheet init" }];
  return components
    .filter((c) => !new RegExp(`["'\`]([a-z]+-)?${escape(c.slug)}["'\`]`).test(text))
    .map((c) => ({ severity: 1, rule: "sheet.coverage", where, message: `the ${c.level} "${c.name}" isn't on the design sheet`, fix: `add an item with id "${c.slug}"` }));
}

/** Serve the project's folder and the review endpoint on this machine, for a sheet with no server of its own. */
export function serveSheet(root = process.cwd(), port = 4747) {
  root = resolve(root);
  const sheet = sheetFiles(root)[0];
  return Bun.serve({
    port, hostname: "127.0.0.1",
    async fetch(req) {
      const answered = await handleReview(req, reviewPath(root));
      if (answered) return answered;
      const url = new URL(req.url);
      if (url.pathname === "/" && sheet) return Response.redirect("/" + relative(root, sheet).split(sep).join("/"));
      const file = resolve(root, "." + decodeURIComponent(url.pathname));
      if (!file.startsWith(root + sep)) return new Response("not found", { status: 404 });
      const f = Bun.file(file);
      return (await f.exists()) ? new Response(f) : new Response("not found", { status: 404 });
    },
  });
}
