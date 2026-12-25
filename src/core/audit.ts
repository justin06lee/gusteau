import { existsSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { codeRoots, loadProject, platformOf, platformRoots } from "./project";
import { readText, walk } from "./store";
import type { Failure } from "./tokens";

/**
 * What a front end is made of, read from its code, and how much of it its design sheet shows. A sheet made for
 * an app that already exists is only done when it shows all of it: every component, every page, every icon.
 *
 * - components: every exported React component (a capitalised function or const in a .tsx/.jsx file), every
 *   .vue and .svelte file, every SwiftUI `View`;
 * - pages: the routes the code declares as files (Next's app/ and pages/, SvelteKit's routes/, Astro's pages/)
 *   and a static site's .html files;
 * - icons: every component in an icons file or folder or named …Icon, every icon imported from an icon library
 *   (lucide, heroicons, react-icons, tabler, phosphor, radix), and every SF Symbol a Swift view names.
 *
 * The sheet shows a component when its code names it (imported, drawn, or listed), a page when it frames its
 * route, an icon when it names it. A piece that draws nothing of its own (a timing helper, a provider) is named
 * on a `gusteau-sheet-skip: Name, Other — why` line in the sheet, and counted as such.
 */

export type PieceKind = "component" | "page" | "icon";
export type Level = "atom" | "molecule" | "organism" | "template" | "page";
export type Piece = {
  kind: PieceKind; name: string; file: string;
  /** The icon library it comes from ("lucide-react"), for an icon that isn't the project's own. */
  from?: string;
  /** A page's route ("/pricing", "/articles/[slug]"). */
  route?: string;
  /** Where it would sit on the sheet: a guess from what it draws, for the agent to settle. */
  level: Level;
  shown: boolean;
  /** Why the sheet leaves it off, when it says so. */
  skipped?: string;
  /** The sheet declares a name of its own that is this piece's, so naming it there doesn't show the app's. */
  clash?: true;
};
export type SheetItem = { id: string; file: string; note: boolean };
export type Audit = {
  /** The sheet's files as project.yaml lists them (or as found), then every file of its own folder. */
  root: string; listed: string[]; sheet: string[]; pieces: Piece[]; items: SheetItem[];
  missing: Piece[]; noNote: string[]; duplicate: string[];
  count: Record<PieceKind, { all: number; shown: number }>;
};

const CODE = /\.(tsx|jsx|vue|svelte|swift)$/;
const SKIP_FILE = /\.(test|spec|stories|story|d)\.[jt]sx?$|(^|\/)(__tests__|__mocks__|stories|tests?)\//;
const ICON_LIBS = /^(lucide-react|lucide-vue-next|lucide-svelte|@heroicons\/react\/[\w/-]+|react-icons\/\w+|@tabler\/icons-react|@phosphor-icons\/react|phosphor-react|@radix-ui\/react-icons|react-feather)$/;

/** Exported components a .tsx/.jsx file declares: PascalCase functions and consts (not CONSTANTS). */
export function exportsOf(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Z][A-Za-z0-9_]*)\s*[<(]/gm)) out.add(m[1]!);
  for (const m of text.matchAll(/^export\s+const\s+([A-Z][A-Za-z0-9_]*)\s*(?::[^=\n]+)?=\s*(?:\(|async\s*\(|function\b|(?:React\.)?(?:memo|forwardRef)\b|<)/gm))
    if (/[a-z]/.test(m[1]!)) out.add(m[1]!);
  // `export { Foo, Bar as Baz }` of local components
  for (const m of text.matchAll(/^export\s*\{([^}]+)\}\s*;?\s*$/gm))
    for (const part of m[1]!.split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()!.trim();
      if (/^[A-Z][a-z]/.test(name) && new RegExp(`\\b(function|const)\\s+${part.trim().split(/\s+as\s+/)[0]}\\b`).test(text)) out.add(name);
    }
  return [...out];
}

export const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1").replace(/<!--[\s\S]*?-->/g, " ");

/** A route from a file-routing path's folders: groups and slots dropped, `[param]` kept. */
const routeOf = (segments: string[]) => "/" + segments.filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith("@") && s !== "index").join("/");

/** The route a file declares, if it is a page in a file router. */
function pageRoute(rel: string): string | null {
  const parts = rel.split(sep);
  const at = (dir: string) => parts.lastIndexOf(dir);
  const file = parts[parts.length - 1]!;
  // Next app router: app/**/page.tsx
  if (/^page\.(tsx|jsx|js|ts|mdx)$/.test(file) && at("app") >= 0) return routeOf(parts.slice(at("app") + 1, -1));
  // SvelteKit: routes/**/+page.svelte
  if (file === "+page.svelte" && at("routes") >= 0) return routeOf(parts.slice(at("routes") + 1, -1));
  // Next pages router and Astro: pages/**.{tsx,jsx,astro,md,mdx}, without _app, _document and api/
  const p = at("pages");
  if (p >= 0 && /\.(tsx|jsx|astro|mdx?)$/.test(file) && !file.startsWith("_") && parts[p + 1] !== "api" && !(parts[p + 1] ?? "").startsWith("_"))
    return routeOf([...parts.slice(p + 1, -1), file.replace(/\.\w+$/, "")]);
  return null;
}

/** Local components a file draws (`<Foo` where Foo is imported from a relative path): how much it is made of. */
const drawsLocal = (text: string) => {
  const local = new Set<string>();
  for (const m of text.matchAll(/^import\s+([^;]+?)\s+from\s+["']((?:\.|@\/|~\/|#\/|\$lib\/)[^"']+)["']/gm))
    for (const n of m[1]!.replace(/[{}]/g, " ").split(/[\s,]+/)) if (/^[A-Z]/.test(n)) local.add(n);
  return [...local].filter((n) => new RegExp(`<${n}[\\s/>.]`).test(text)).length;
};

/** One export's code: from its declaration to the next export's, with the file's imports in front. */
export function bodyOf(text: string, name: string, names: string[]): string {
  if (names.length < 2) return text;
  const at = text.search(new RegExp(`^export\\s+(?:default\\s+)?(?:async\\s+)?(?:function|const)\\s+${name}\\b`, "m"));
  if (at < 0) return text;
  const rest = text.slice(at + 1), next = rest.search(/^export\s/m);
  const imports = text.match(/^import[^;]+;?$/gm)?.join("\n") ?? "";
  return imports + "\n" + text.slice(at, next < 0 ? undefined : at + 1 + next);
}

function guessLevel(name: string, text: string, kind: PieceKind): Level {
  if (kind === "page") return "page";
  if (kind === "icon") return "atom";
  if (/(Layout|Shell|Frame)$/.test(name)) return "template";
  const n = drawsLocal(text);
  if (n >= 4 || (n >= 1 && /(Sidebar|Header|Nav|Navbar|Footer|Panel|Pane|Dialog|Sheet|Modal|Settings|Inspector|Transcript|Page|Screen|Deck|Grid|Table|List)$/.test(name))) return "organism";
  return n >= 1 ? "molecule" : "atom";
}

/** What the code is made of, with no sheet in view. `apart`: folders that are other platforms' code. */
export function inventory(dirs: string[], base = dirs[0]!, skipFiles: Set<string> = new Set(), apart: string[] = []): Omit<Piece, "shown">[] {
  const out: Omit<Piece, "shown">[] = [];
  const icons = new Map<string, { file: string; from?: string }>();
  for (const dir of dirs) {
    for (const file of walk(dir)) {
      const abs = resolve(file);
      if (skipFiles.has(abs) || apart.some((a) => abs.startsWith(a + sep))) continue;
      const inDir = relative(dir, file), rel = relative(base, file);
      if (SKIP_FILE.test(inDir.split(sep).join("/")) || inDir.split(sep).some((d) => d.startsWith("."))) continue;
      const ext = extname(file);
      // the sheet's own wiring (its route, its entry page) says who wrote it
      if (/\.(tsx|jsx|ts|js|html|swift)$/.test(file) && (readText(file) ?? "").slice(0, 400).includes("gusteau sheet init")) continue;
      // a static site's pages
      if (ext === ".html") {
        if (!/^(design|sheet)\.html$/.test(basename(file)) && !/(^|\/)(public|static|assets|coverage|playwright-report)\//.test(inDir.split(sep).join("/"))) {
          // an app's entry (index.html with a module script and a mount point) is its "/"
          const html = readText(file) ?? "";
          const entry = basename(file) === "index.html" && /type=["']module["']/.test(html) && /id=["'](root|app)["']/.test(html);
          out.push({ kind: "page", name: rel, file: rel, route: entry ? "/" : "/" + inDir.split(sep).join("/"), level: "page" });
        }
        continue;
      }
      const route = pageRoute(inDir);
      if (route != null) { out.push({ kind: "page", name: route, file: rel, route, level: "page" }); continue; }
      if (!CODE.test(file)) {
        // icons from a library, used in plain .ts files too
        if (/\.(ts|js)$/.test(file)) collectIcons(readText(file) ?? "", rel, icons);
        continue;
      }
      const text = readText(file) ?? "";
      collectIcons(text, rel, icons);
      if (ext === ".swift") {
        // generic views too (Composer<Content: View>); a private one is part of the view its file draws, and can't be named elsewhere
        for (const m of text.matchAll(/^([ \t]*)((?:@\w+\s+)*(?:(?:public|internal|private|fileprivate)\s+)?)struct\s+([A-Z]\w*)\s*(?:<[^>{]*>)?\s*:\s*(?:[\w.]+\s*,\s*)*View\b/gm))
          if (!/Previews?$/.test(m[3]!) && !/\b(private|fileprivate)\b/.test(m[2]!)) out.push({ kind: "component", name: m[3]!, file: rel, level: guessLevel(m[3]!, text, "component") });
        continue;
      }
      if (ext === ".vue" || ext === ".svelte") {
        if (basename(file).startsWith("+")) continue; // SvelteKit's layouts and errors
        const name = basename(file, ext);
        out.push({ kind: inIcons(rel, name) ? "icon" : "component", name, file: rel, level: inIcons(rel, name) ? "atom" : guessLevel(name, text, "component") });
        continue;
      }
      // a Next layout or a state page (not-found, error, loading) is a piece of its own
      const names = exportsOf(text);
      for (const name of names) {
        const kind: PieceKind = inIcons(rel, name) ? "icon" : "component";
        out.push({ kind, name, file: rel, level: /^layout\.|^template\./.test(basename(file)) ? "template" : guessLevel(name, bodyOf(text, name, names), kind) });
      }
    }
  }
  for (const [name, i] of icons) out.push({ kind: "icon", name, file: i.file, ...(i.from ? { from: i.from } : {}), level: "atom" });
  // SwiftUI has no imports to follow: a view's level is how many of the app's other views its body draws
  const views = out.filter((p) => p.kind === "component" && p.file.endsWith(".swift"));
  const names = new Set(views.map((v) => v.name));
  for (const v of views) {
    const text = readText(resolve(base, v.file)) ?? "";
    const at = text.search(new RegExp(`\\bstruct\\s+${v.name}\\b`));
    const rest = text.slice(at + 1), next = rest.search(/^\s*(?:private\s+|fileprivate\s+)?struct\s/m);
    const body = text.slice(at, next < 0 ? undefined : at + 1 + next);
    const draws = [...names].filter((n) => n !== v.name && new RegExp(`\\b${n}\\s*[({]`).test(body)).length;
    v.level = /(View|Screen|Page)$/.test(v.name) && draws >= 2 ? "organism" : draws >= 4 ? "organism" : draws >= 1 ? "molecule" : "atom";
  }
  return out;
}

const inIcons = (rel: string, name: string) => /(^|[\\/])icons?([\\/]|\.\w+$)/i.test(rel) || /^Icons?\.\w+$/.test(basename(rel)) || (/Icon$/.test(name) && name !== "Icon");

function collectIcons(text: string, rel: string, into: Map<string, { file: string; from?: string }>) {
  for (const m of text.matchAll(/^import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/gm)) {
    if (!ICON_LIBS.test(m[2]!)) continue;
    for (const part of m[1]!.split(",")) {
      const name = part.trim().split(/\s+as\s+/)[0]!.trim();
      if (/^[A-Z]/.test(name) && !/^(type|LucideProps|LucideIcon|IconProps|IconType)$/.test(name) && !into.has(name)) into.set(name, { file: rel, from: m[2]! });
    }
  }
  // SF Symbols: every name on a line that hands one over (systemName:, systemImage:, symbol:, icon…), ternaries too
  if (rel.endsWith(".swift"))
    for (const line of text.split("\n").filter((l) => /systemName|systemImage|symbol|icon/i.test(l) && !/^\s*\/\//.test(l)))
      for (const m of line.matchAll(/"([a-z0-9]+(?:\.[a-z0-9]+)*)"/g)) if (!into.has(m[1]!)) into.set(m[1]!, { file: rel, from: "SF Symbols" });
}

/** The items a sheet holds (a flow is one too): `<Item id="…" note="…">` in a component sheet, `data-item="…" data-note="…"` in HTML. */
export function sheetItems(text: string, file: string): SheetItem[] {
  const out: SheetItem[] = [];
  for (const m of text.matchAll(/<(?:Item|Flow)\b/g)) {
    const tag = openingTag(text, m.index!);
    const id = /\bid=(?:"([^"]+)"|'([^']+)'|\{\s*["'`]([^"'`]+)["'`]\s*\})/.exec(tag);
    if (id) out.push({ id: id[1] ?? id[2] ?? id[3]!, file, note: /\bnote=\S/.test(tag) });
  }
  for (const m of text.matchAll(/<[a-z]+\b[^>]*\bdata-item="([^"]+)"[^>]*>/g)) out.push({ id: m[1]!, file, note: /\bdata-note="[^"]+"/.test(m[0]) });
  // SwiftUI: SheetItem(id: "atoms/eye", name: "…", note: "…") { … }; an id built at run time isn't counted
  if (file.endsWith(".swift"))
    for (const m of text.matchAll(/\b[A-Z]\w*(?:Item|Flow)\s*(?:<[^>(]*>)?\(\s*id:\s*"((?:[^"\\]|\\.)*)"/g)) {
      if (m[1]!.includes("\\(")) continue;
      const call = callArgs(text, m.index! + m[0].indexOf("("));
      out.push({ id: m[1]!, file, note: /\bnote:\s*"[^"]/.test(call) });
    }
  return out;
}

/** A call's arguments, from its `(` to the matching `)`, past strings. */
export function callArgs(text: string, at: number): string {
  let depth = 0, quote = false;
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (quote) { if (c === '"' && text[i - 1] !== "\\") quote = false; continue; }
    if (c === '"') quote = true;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return text.slice(at, i + 1);
  }
  return text.slice(at);
}

/** A JSX opening tag from `<` to its own `>`, past braces and quotes. */
export function openingTag(text: string, at: number): string {
  let depth = 0, quote = "";
  for (let i = at + 1; i < text.length; i++) {
    const c = text[i]!;
    if (quote) { if (c === quote && text[i - 1] !== "\\") quote = ""; continue; }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return text.slice(at, i + 1);
  }
  return text.slice(at);
}

/** Names a sheet says it leaves off, with why: `gusteau-sheet-skip: Linger, Telemetry — they draw nothing`. */
export function skipsIn(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/gusteau-sheet-skip:\s*([^\n]*?)\s*(?:—|--|:)\s*([^\n*]+?)\s*(?:\*\/|-->|\}|$)/gm))
    for (const n of m[1]!.split(",")) if (n.trim()) out.set(n.trim(), m[2]!.trim());
  return out;
}

/** Every export a relative `import * as X from "…"` takes in, by the file it resolves to. */
function namespaceImports(text: string, from: string): string[] {
  const files: string[] = [];
  for (const m of text.matchAll(/import\s+\*\s+as\s+\w+\s+from\s+["'](\.[^"']+)["']/g)) {
    const base = resolve(dirname(from), m[1]!);
    for (const f of [base, ...[".tsx", ".jsx", ".ts", ".js"].map((e) => base + e), ...["index.tsx", "index.ts"].map((e) => join(base, e))])
      if (existsSync(f) && statSync(f).isFile()) { files.push(resolve(f)); break; }
  }
  return files;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A route as the sheet would frame it: `[slug]` takes any one segment. */
const routeRe = (route: string) =>
  new RegExp(`["'\`(]${route === "/" ? "/" : route.split("/").map((s) => (/^\[\.\.\..+\]$|^\[\[\.\.\..+\]\]$/.test(s) ? "[^\"'`?#]+" : /^\[.+\]$/.test(s) ? "[^/\"'`?#]+" : escapeRe(s))).join("/")}(?:index\\.html)?[?#"'\`)]`);

const SHEET_NAME = /^(Design|DesignSheet|design-sheet|DesignSheetView)\.(tsx|jsx|vue|svelte|swift)$|^sheet\.html$/;

/** The files a project's sheet is in: as project.yaml says, else a Design.tsx (sheet.html, DesignSheet.swift…) in its code. */
export function sheetPaths(root: string): string[] {
  const s = loadProject(root).sheet;
  const set = (Array.isArray(s) ? s : s ? [s] : []).map((p) => resolve(root, p));
  if (set.length) return set;
  const apart = platformOf(root) ? [] : platformRoots(root).map((p) => p.root);
  return codeRoots(root).flatMap((d) => walk(d)).filter((f) => SHEET_NAME.test(basename(f)) && !apart.some((a) => resolve(f).startsWith(a + sep))).map((f) => resolve(f));
}

const SHEET_DIR = /^(design|design-sheet|sheet)$/i;
const SHEET_CODE = /\.(tsx|jsx|ts|js|vue|svelte|swift|html|astro)$/;

/** Every file of the sheet: the ones project.yaml lists, and every code file in a folder of the sheet's own (design/). */
export function sheetFiles(root: string): string[] {
  const listed = sheetPaths(root).filter((f) => existsSync(f));
  const out = new Set(listed);
  for (const f of listed) if (SHEET_DIR.test(basename(dirname(f)))) for (const x of walk(dirname(f))) if (SHEET_CODE.test(x)) out.add(resolve(x));
  return [...out];
}

/** What the project's front end is made of, and how much of it its design sheet shows. */
export function audit(root = process.cwd()): Audit {
  root = resolve(root);
  const listed = sheetPaths(root).filter((f) => existsSync(f));
  const sheet = sheetFiles(root);
  const texts = sheet.map((f) => readText(f) ?? "");
  const code = stripComments(texts.join("\n"));
  const skips = new Map(texts.flatMap((t) => [...skipsIn(t)]));
  const covered = new Set(sheet.flatMap((f, i) => namespaceImports(texts[i]!, f)));
  // names the sheet imports (as the module exports them), and names it declares itself (its Item, Stage, Page…),
  // which only count when imported: an app's own Stage isn't shown by the sheet's
  const imported = new Set<string>();
  for (const m of code.matchAll(/^\s*import\s+(?:type\s+)?([^;]+?)\s+from\s+["'][^"']+["']/gm)) {
    const [def, named] = [m[1]!.replace(/\{[^}]*\}/, "").replace(/,/g, "").trim(), /\{([^}]*)\}/.exec(m[1]!)?.[1] ?? ""];
    if (/^[A-Z]\w*$/.test(def)) imported.add(def);
    for (const part of named.split(",")) { const n = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]!.trim(); if (n) imported.add(n); }
  }
  const declared = new Set([...code.matchAll(/\b(?:function|const|let|class|struct|enum)\s+([A-Z]\w*)/g)].map((m) => m[1]!));
  // the sheet's own files aren't pieces of the app: its folder when it has one of its own (design/), else its files
  const skipFiles = new Set(sheet);
  for (const f of listed) {
    const d = dirname(f);
    if (SHEET_DIR.test(basename(d))) for (const x of walk(d)) skipFiles.add(resolve(x));
  }
  const apart = platformOf(root) ? [] : platformRoots(root).map((p) => p.root);
  const dirs = codeRoots(root);
  const pieces: Piece[] = inventory(dirs, root, skipFiles, apart).map((p) => {
    const skipped = skips.get(p.name) ?? (p.route ? skips.get(p.route) : undefined);
    const abs = resolve(root, p.file);
    const shown = !!skipped
      || (p.kind === "page" ? routeRe(p.route!).test(code) || (p.file.endsWith(".html") && code.includes(basename(p.file)) && p.route !== "/index.html")
        : covered.has(abs) || imported.has(p.name) || (!declared.has(p.name) && new RegExp(`(?<![\\w.-])${escapeRe(p.name)}(?![\\w-])`).test(code)));
    const clash = !shown && p.kind !== "page" && declared.has(p.name);
    return { ...p, shown, ...(skipped ? { skipped } : {}), ...(clash ? { clash: true as const } : {}) };
  });
  // a static site's index.html is its "/" too
  for (const p of pieces) if (p.kind === "page" && /(^|\/)index\.html$/.test(p.route!) && !p.shown) p.shown = routeRe(p.route!.replace(/index\.html$/, "")).test(code) || code.includes(p.route!.slice(1));
  const items = sheet.flatMap((f, i) => sheetItems(stripComments(texts[i]!), relative(root, f)));
  const ids = items.map((i) => i.id);
  const count = Object.fromEntries((["component", "page", "icon"] as const).map((k) => {
    const all = pieces.filter((p) => p.kind === k);
    return [k, { all: all.length, shown: all.filter((p) => p.shown).length }];
  })) as Audit["count"];
  return {
    root, listed, sheet, pieces, items, count,
    missing: pieces.filter((p) => !p.shown),
    noNote: items.filter((i) => !i.note && !/^tokens-/.test(i.id)).map((i) => i.id),
    duplicate: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))],
  };
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** "17 of 40 components, 3 of 12 pages, all 9 icons" */
export function coverageLine(a: Audit): string {
  return (["component", "page", "icon"] as const).filter((k) => a.count[k].all).map((k) => {
    const { all, shown } = a.count[k];
    return shown === all ? `all ${plural(all, k)}` : `${shown} of ${plural(all, k)}`;
  }).join(", ") || "nothing it could find";
}

/** "40 components, 12 pages, 9 icons" */
const sizeLine = (a: Audit) => (["component", "page", "icon"] as const).filter((k) => a.count[k].all).map((k) => plural(a.count[k].all, k)).join(", ");

/** What check says of the sheet: no sheet for a front end, pieces it leaves out, items with no note. */
export function auditFailures(a: Audit): Failure[] {
  if (!a.pieces.length) return [];
  const rel = (f: string) => relative(a.root, f) || f;
  if (!a.sheet.length)
    return [{ severity: 2, rule: "sheet.none", where: a.root, message: `a front end of ${sizeLine(a)} with no design sheet`, fix: "gusteau sheet init, then put every piece on it (gusteau sheet audit lists them)" }];
  return [
    ...a.missing.map((p) => ({
      severity: 1, rule: "sheet.missing", where: p.kind === "page" ? `${p.file} (${p.route})` : `${p.file}#${p.name}`,
      message: `${p.kind === "page" ? `the page ${p.route}` : `${p.kind === "icon" ? "the icon" : "the " + p.level} ${p.name}`} isn't on the design sheet`,
      fix: p.clash ? `the sheet declares a ${p.name} of its own, which hides the app's: import the app's under another name (import { ${p.name} as App${p.name} }) and show it, or rename the sheet's`
        : p.kind === "page" ? `frame it live on the sheet (an iframe of ${p.route})` : p.kind === "icon" ? "name it on the sheet's icon item" : `an <Item> with the real ${p.name} and sample data, under ${p.level}s; or name it on a gusteau-sheet-skip line with why, if it draws nothing`,
    })),
    ...a.noNote.map((id) => ({ severity: 1, rule: "sheet.note", where: `${a.items.find((i) => i.id === id)?.file ?? rel(a.listed[0] ?? a.root)} #${id}`, message: `the sheet's item ${id} has no note`, fix: "one or two lines: what it is, and why it looks the way it does" })),
    ...a.duplicate.map((id) => ({ severity: 1, rule: "sheet.duplicate", where: `${a.items.filter((i) => i.id === id).map((i) => i.file).join(", ")} #${id}`, message: `two items on the sheet are ${id}; their verdicts and threads would mix`, fix: "give each its own id" })),
  ];
}

/** The audit as a reader wants it: how much is shown, then what's missing, grouped by level, smallest first. */
export function formatAudit(a: Audit, name: string): string {
  const rel = (f: string) => relative(a.root, f) || f;
  if (!a.pieces.length) return `${name}: no components, pages or icons found in ${codeRoots(a.root).map(rel).join(", ")}`;
  const files = a.listed.length > 2 ? `${rel(a.listed[0]!)} and ${a.listed.length - 1} more files` : a.listed.map(rel).join(", ");
  const head = a.sheet.length
    ? `${name}: the design sheet (${files}) shows ${coverageLine(a)}; ${plural(a.items.length, "item")}.`
    : `${name}: no design sheet yet. The front end has ${sizeLine(a)}. \`gusteau sheet init\` makes one; every piece below goes on it.`;
  const out = [head];
  const order: Level[] = ["atom", "molecule", "organism", "template", "page"];
  const missing = a.sheet.length ? a.missing : a.pieces;
  if (missing.length) {
    out.push("", a.sheet.length ? `Not on the sheet (${missing.length}), by the level each likely sits at:` : "What it is made of, by the level each likely sits at:");
    for (const level of order) {
      const at = missing.filter((p) => p.level === level);
      if (!at.length) continue;
      out.push(`  ${level}s`);
      const icons = at.filter((p) => p.kind === "icon");
      for (const p of at.filter((p) => p.kind !== "icon")) out.push(`    ${p.kind === "page" ? p.route!.padEnd(28) : p.name.padEnd(28)} ${p.file}`);
      const own = icons.filter((p) => !p.from);
      if (own.length) out.push(`    icons: ${own.map((p) => p.name).join(", ")}`);
      for (const lib of new Set(icons.flatMap((p) => (p.from ? [p.from] : []))))
        out.push(`    icons from ${lib}: ${icons.filter((p) => p.from === lib).map((p) => p.name).join(", ")}`);
    }
  }
  const clash = a.missing.filter((p) => p.clash);
  if (clash.length) out.push("", `Names the sheet declares itself, hiding the app's own: ${clash.map((p) => `${p.name} (${p.file})`).join(", ")}. Import the app's under another name (import { X as AppX }) and show it, or rename the sheet's.`);
  const skipped = a.pieces.filter((p) => p.skipped);
  if (skipped.length) out.push("", `Left off on purpose: ${skipped.map((p) => `${p.name} (${p.skipped})`).join("; ")}`);
  if (a.noNote.length) out.push("", `Items with no note: ${a.noNote.join(", ")}`);
  if (a.duplicate.length) out.push("", `Ids used twice: ${a.duplicate.join(", ")}`);
  if (a.sheet.length && !a.missing.length && !a.noNote.length && !a.duplicate.length) out.push("", "Everything the code has is on the sheet. Now look at it: each item should draw, with its sample data, the way the app does.");
  return out.join("\n");
}
