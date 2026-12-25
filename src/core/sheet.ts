import { existsSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { exportTokens, fontsCss, typeNames } from "./export";
import { loadProject, platformOf, platformRoots, projectName, reviewPath, saveProject } from "./project";
import { handleReview } from "./review-handler";
import { readJson, readText, writeJson, writeText } from "./store";
import { loadTokens, type Tokens } from "./tokens";
import designTsx from "../../templates/sheet/Design.tsx.tmpl" with { type: "text" };
import flowsTsx from "../../templates/sheet/flows.tsx.tmpl" with { type: "text" };
import flowsCss from "../../templates/sheet/flows.css" with { type: "text" };
import sheetHtml from "../../templates/sheet/sheet.html" with { type: "text" };
import sheetCss from "../../templates/sheet/sheet.css" with { type: "text" };
import nextPage from "../../templates/sheet/next-page.tsx.tmpl" with { type: "text" };
import nextRoute from "../../templates/sheet/next-route.ts.tmpl" with { type: "text" };
import vitePlugin from "../../templates/sheet/vite-plugin.ts.tmpl" with { type: "text" };
import viteMain from "../../templates/sheet/vite-main.tsx.tmpl" with { type: "text" };
import designHtml from "../../templates/sheet/design.html.tmpl" with { type: "text" };
import designSwift from "../../templates/sheet/DesignSheet.swift.tmpl" with { type: "text" };
// a copy of ./review-handler.ts, which the bundler can't also take as text; a test keeps the two the same
import handlerSource from "../../templates/sheet/review-handler.ts.tmpl" with { type: "text" };

/** How the sheet is built: a route in a Next app, a page in a Vite app's dev server, a React page for a Bun server, one HTML file, or a debug-only SwiftUI screen. */
export const STACKS = ["next", "vite", "react-bun", "html", "swiftui"] as const;
export type Stack = (typeof STACKS)[number];

export type SheetInit = { sheet: string; review: string; stack: Stack; wrote: string[]; kept: string[]; next: string[] };

/** The stack a front end is built on, from its package.json: Next, Vite, React (served by Bun), else plain HTML. */
export function detectStack(root: string): Stack {
  if (existsSync(join(root, "Package.swift")) || readdirSync(root).some((f) => f.endsWith(".xcodeproj"))) return "swiftui";
  const pkg = readJson<{ dependencies?: Record<string, string>; devDependencies?: Record<string, string> } | null>(join(root, "package.json"), null);
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  if (deps.next) return "next";
  if (deps.vite) return "vite";
  if (deps.react) return "react-bun";
  return "html";
}

/**
 * The frame's own values: the platform's tokens under names of the sheet's own (--d-*), so the frame never meets
 * the app's variables. Without tokens, quiet neutral ones.
 */
export function frameCss(t: Tokens | null): string {
  const c = t?.color ?? { bg: "#fafafa", surface: "#f0f0f0", text: "#1a1a1a", muted: "#666666", border: "#e2e2e2", accent: "#2563eb", onAccent: "#ffffff" };
  const space = t?.space ?? [4, 8, 16, 24, 48];
  const step = (i: number) => space[Math.min(i, space.length - 1)]!;
  const type = t?.type ?? { body: 16, scale: [13, 16, 20, 25, 31], leading: 1.5, leadingTight: 1.2, ratio: 1.25 };
  const names = typeNames(type as Tokens["type"]), at = (n: string, fb: number) => type.scale[names.indexOf(n)] ?? fb;
  const r = t?.radius ?? { sm: 4, md: 8, lg: 12 };
  const f = t?.font ?? { heading: "system-ui", body: "system-ui", mono: "ui-monospace" };
  const vars: [string, string][] = [
    ["bg", c.bg], ["surface", c.surface], ["text", c.text], ["muted", c.muted], ["border", c.border], ["accent", c.accent], ["on-accent", c.onAccent],
    ["font-heading", `"${f.heading}"`], ["font-body", `"${f.body}"`], ["font-mono", `"${f.mono}"`],
    ["t-sm", `${at("sm", type.body)}px`], ["t-body", `${type.body}px`], ["t-md", `${at("md", type.body)}px`], ["t-lg", `${at("lg", at("md", type.body))}px`],
    ["leading", String(type.leading)], ["leading-tight", String(type.leadingTight)],
    ...[0, 1, 2, 3, 4].map((i) => [`s-${i + 1}`, `${step(i)}px`] as [string, string]),
    ["r-sm", `${r.sm}px`], ["r-md", `${r.md}px`], ["r-lg", `${r.lg}px`],
    ["fast", `${t?.motion.fast ?? 120}ms`], ["ease", t?.motion.easing ?? "ease-out"],
    // the frame's own sizes, fixed: a sheet is read on a desktop screen whatever the app's scale
    ["width", "1240px"], ["column", "360px"], ["token", "200px"], ["icon", "96px"], ["stage", "320px"], ["template", "160px"], ["page", "400px"], ["pic", "64px"],
  ];
  return `.design {\n${vars.map(([k, v]) => `  --d-${k}: ${v};`).join("\n")}\n}`;
}

/** A module path from one file to another, as an import writes it: relative, without its extension. */
const importPath = (from: string, to: string) => {
  const p = relative(dirname(from), to).split(sep).join("/").replace(/\.(tsx?|jsx?)$/, "");
  return p.startsWith(".") ? p : `./${p}`;
};

/** The stylesheets the app's entry loads (`import "./styles.css"`), as imports from the sheet's folder. */
function appCss(root: string, dir: string): string {
  for (const entry of ["src/main.tsx", "src/main.jsx", "src/index.tsx", "src/index.jsx", "src/main.ts", "src/App.tsx", "web/main.tsx", "main.tsx", "index.tsx"]) {
    const text = readText(join(root, entry));
    if (!text) continue;
    const css = [...text.matchAll(/^import\s+["'](\.[^"']+\.(?:css|scss|sass|less))["'];?\s*$/gm)].map((m) => resolve(root, dirname(entry), m[1]!));
    if (css.length) return css.map((f) => `import "${relative(dir, f).split(sep).join("/").replace(/^(?!\.)/, "./")}"; // the app's own stylesheet, so specimens draw as they do in the app\n`).join("");
  }
  return `// import "../styles.css"; // the app's own stylesheet: specimens need it to draw as they do in the app\n`;
}

/** Where a SwiftUI app's own code is: the folder named for its Xcode project, else Sources/<first>, else the folder itself. */
function swiftSources(root: string): string {
  const proj = readdirSync(root).find((f) => f.endsWith(".xcodeproj"));
  if (proj && existsSync(join(root, proj.replace(/\.xcodeproj$/, "")))) return proj.replace(/\.xcodeproj$/, "");
  const sources = join(root, "Sources");
  if (existsSync(sources)) { const first = readdirSync(sources, { withFileTypes: true }).find((d) => d.isDirectory()); if (first) return join("Sources", first.name); }
  return ".";
}

/** Where a Next app keeps its routes: src/app or app. */
const nextAppDir = (root: string) => (existsSync(join(root, "src", "app")) ? join(root, "src", "app") : join(root, "app"));

/**
 * Set up a project's design sheet, the app's own page: with the stack's wiring (a Next route and route handler,
 * a Vite dev-server plugin and entry, a Bun handler to mount, or one HTML file and `gusteau sheet serve`), the
 * frame's stylesheet, the review endpoint, and an empty review file; and note in project.yaml where they are.
 * Files already there are kept unless `force`. With mycelium, item ids are its slugs; the sheet is still this page.
 */
export function initSheet(root = process.cwd(), opts: { stack?: Stack; dir?: string; force?: boolean } = {}): SheetInit {
  root = resolve(root);
  // a platform's sheet is named for it: "Quill mobile"
  const name = [projectName(root), platformOf(root)].filter(Boolean).join(" ");
  if (!platformOf(root) && platformRoots(root).length) throw new Error(`this product has platforms (${platformRoots(root).map((p) => p.name).join(", ")}); each gets its own sheet: pass --platform <name>`);
  const set = loadProject(root);
  const stack = opts.stack ?? detectStack(root);
  const src = existsSync(join(root, "src"));
  const dir = resolve(root, opts.dir ?? (stack === "swiftui" ? join(swiftSources(root), "Design") : (stack === "next" || stack === "vite") && src ? "src/design" : "design"));
  const tokens = loadTokens(root);
  const review = set.review ? resolve(root, set.review) : join(stack === "html" || stack === "react-bun" ? dir : join(root, "design"), "review.json");
  const reviewRel = relative(root, review).split(sep).join("/");
  const sheet = join(dir, stack === "html" ? "sheet.html" : stack === "swiftui" ? "DesignSheet.swift" : "Design.tsx");
  // the route that draws the sheet is part of it too: it may hand server-drawn pieces in
  const also: string[] = [];
  const fill = (text: string) => text
    .replaceAll("__USE_CLIENT__", stack === "next" ? `"use client";\n/* eslint-disable @next/next/no-img-element -- pictures pasted into review notes, served by the review endpoint */\n\n` : "")
    .replaceAll("__APP_CSS__", stack === "next" ? "" : appCss(root, dir))
    .replaceAll("__REVIEW__", reviewRel)
    .replaceAll("__NAME__", name);
  const files: [string, string][] = stack === "swiftui" ? [[sheet, designSwift]] : [
    ...(stack === "html"
      ? [[sheet, sheetHtml as unknown as string]] as [string, string][]
      : [[sheet, designTsx], [join(dir, "flows.tsx"), flowsTsx], [join(dir, "review-handler.ts"), handlerSource]] as [string, string][]),
    [join(dir, "sheet.css"), sheetCss.replace("/*__FRAME__*/", frameCss(tokens))],
    [join(dir, "flows.css"), flowsCss as unknown as string],
    ...(tokens ? [[join(dir, "fonts.css"), fontsCss(tokens.font)]] as [string, string][] : []),
    ...(tokens && stack === "html" ? [[join(dir, "tokens.css"), exportTokens(tokens, "css")]] as [string, string][] : []),
  ];
  const next: string[] = [];
  if (stack === "next") {
    const app = nextAppDir(root);
    const page = join(app, "design", "page.tsx"), route = join(app, "api", "design", "[...path]", "route.ts");
    files.push([page, nextPage.replace("__DESIGN_IMPORT__", importPath(page, sheet))], [route, nextRoute.replace("__HANDLER_IMPORT__", importPath(route, join(dir, "review-handler.ts")))]);
    also.push(page);
    next.push("run the dev server and open /design (a production build answers not found there)", "a server component can't be imported by the client sheet: draw it in app/design/page.tsx and hand it in, <Design server={{ planGrid: <PlanGrid /> }} />");
  } else if (stack === "swiftui") {
    next.push("open the sheet from the app's entry in debug builds: if ProcessInfo.processInfo.arguments.contains(\"-design\") { DesignSheet() }, then launch with -design", "add the Design folder to the app's target, if the project doesn't take new files in by itself", "run `gusteau sheet serve` on the Mac while reviewing; a real device needs `--host 0.0.0.0` and the launch argument -review http://<mac>.local:4747");
  } else if (stack === "vite") {
    files.push([join(dir, "vite-plugin.ts"), vitePlugin], [join(dir, "main.tsx"), viteMain], [join(root, "design.html"), designHtml.replace("__MAIN__", relative(root, join(dir, "main.tsx")).split(sep).join("/"))]);
    next.push(`add the review endpoint to vite.config: import { designSheet } from "${importPath(join(root, "vite.config.ts"), join(dir, "vite-plugin.ts"))}"; plugins: [..., designSheet()]`, "wrap <Design /> in main.tsx in the providers the app's entry uses, then open /design.html on the dev server");
  } else if (stack === "react-bun") {
    next.push(`mount the review endpoint first in the server's fetch: const r = await handleReview(req, "${reviewRel}"); if (r) return r;`, "route /design to <Design />, with the app's stylesheet loaded");
  } else next.push("link the app's stylesheet in the sheet's <head>; `gusteau sheet serve` serves it with the review endpoint");
  // a sheet from before there were flows keeps its own page, and takes them in by hand
  const old = !opts.force && existsSync(sheet) && !/\bFlows?\b|data-flow/.test(readText(sheet) ?? "");
  if (old) next.push(stack === "html" ? "this sheet has no flows yet: link flows.css, and take the Flows section and the steps() script from a fresh one (gusteau sheet template html prints it)"
    : stack === "swiftui" ? "this sheet has no flows yet: take SheetFlow, SheetStep and FlowsLevel from a fresh one (gusteau sheet template swiftui prints it), and add `flows` to SheetLevel"
    : `this sheet has no flows yet: import { Flows, Flow, Step } from "./flows" in ${relative(root, sheet).split(sep).join("/")}, and draw <Flows>…</Flows> after the pages (it needs Item exported)`);
  next.push("then put every piece on it: `gusteau sheet audit` lists what the code has that the sheet doesn't show yet", "then how it works: `gusteau flows` lists every piece something is done with, for the flows to walk through");
  const wrote: string[] = [], kept: string[] = [];
  for (const [path, text] of files) {
    if (existsSync(path) && !opts.force) { kept.push(path); continue; }
    writeText(path, fill(text));
    wrote.push(path);
  }
  if (!existsSync(review)) { writeJson(review, { items: {} }); wrote.push(review); }
  // the sheet's files, kept with any the project already lists (a sheet split over several files)
  const posix = (f: string) => relative(root, f).split(sep).join("/");
  const before = Array.isArray(set.sheet) ? set.sheet : set.sheet ? [set.sheet] : [];
  const listed = [...new Set([posix(sheet), ...also.map(posix), ...before])];
  saveProject({ review: reviewRel, sheet: listed.length === 1 ? listed[0] : listed, sheetBy: undefined }, root);
  return { sheet, review, stack, wrote, kept, next };
}

/** A stack's sheet as it ships, to take a part of it into one already made. */
export const sheetTemplate = (stack: Stack): string => (stack === "html" ? (sheetHtml as unknown as string) : stack === "swiftui" ? designSwift : designTsx);

export function sheetFiles(root = process.cwd()): string[] {
  const s = loadProject(root).sheet;
  return (Array.isArray(s) ? s : s ? [s] : []).map((p) => resolve(root, p));
}

/**
 * Serve the project's folder and the review endpoint, for a sheet with no server of its own (an HTML sheet, a
 * native app's). On this machine only, unless `host` opens it to the network (a sheet on a real phone).
 */
export function serveSheet(root = process.cwd(), port = 4747, host = "127.0.0.1") {
  root = resolve(root);
  const sheet = sheetFiles(root)[0];
  return Bun.serve({
    port, hostname: host,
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
