import { relative, resolve, sep } from "node:path";
import { hslToHex, normalizeHex } from "./color";
import { EXPORT_MARK } from "./export";
import { loadForm, loadKind, rulesFor } from "./kind";
import { loadRules, type Rule } from "./rules";
import { codeRoots, platformOf, platformRoots } from "./project";
import { audit, auditFailures, sheetFiles } from "./audit";
import { lintBehaviour } from "./behave";
import { flowFailures, flows } from "./flows";
import { readText, walk } from "./store";
import { TASTE_RULES } from "./taste";
import { type Failure, loadTokens, tokensPath, validateTokens } from "./tokens";

type Kind = "color" | "radius" | "type" | "space";
const SEVERITY: Record<Kind, number> = { color: 3, radius: 2, type: 2, space: 1 };
const EXT = /\.(css|scss|sass|less|html|vue|svelte|astro|jsx|tsx|js|ts|qml|swift)$/;

const kindOf = (prop: string): Kind | null =>
  /radius/i.test(prop) ? "radius"
  : /font[-.]?(size|pixelSize|pointSize)|fontSize|line-?height|^text$|^leading$|^size$/i.test(prop) ? "type"
  : /^(padding|margin|gap|spacing|row-?gap|column-?gap|p[xytrbl]?|m[xytrbl]?|space-[xy])|padding|margins?$/i.test(prop) ? "space"
  : null;

/** Numbers and colors anywhere in a tokens object, with the first path each number sits at. */
export function flattenTokens(obj: unknown, out = { numbers: new Set<number>([0, 1]), colors: new Set<string>(), paths: new Map<number, string[]>() }, path = "") {
  const num = (n: number) => (out.numbers.add(n), out.paths.set(n, [...(out.paths.get(n) ?? []), path]));
  if (typeof obj === "number") num(obj);
  else if (typeof obj === "string") {
    const hex = obj.startsWith("#") && normalizeHex(obj);
    if (hex) out.colors.add(hex);
    for (const m of obj.matchAll(/(\d+(?:\.\d+)?)px/g)) num(+m[1]!);
  } else if (obj && typeof obj === "object")
    for (const [k, v] of Object.entries(obj)) if (k !== "default") flattenTokens(v, out, path ? `${path}.${k}` : k);
  return out;
}

export async function loadTokenSource(path?: string, root?: string): Promise<{ values: unknown; path: string } | null> {
  if (!path) {
    const t = loadTokens(root);
    return t && { values: t, path: tokensPath(root) };
  }
  const abs = resolve(path);
  if (abs.endsWith(".json")) return { values: JSON.parse(readText(abs)!), path: abs };
  return { values: await import(abs), path: abs };
}

const PATTERNS: { ext: RegExp; re: RegExp }[] = [
  // CSS-like declarations: `border-radius: 9px`, `padding: 5px 10px`
  { ext: /\.(css|scss|sass|less|html|vue|svelte|astro)$/, re: /(?<![\w-])((?:border-(?:[a-z]+-)*radius)|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|gap|row-gap|column-gap|font-size)\s*:\s*([^;{}\n]+)/g },
  // style objects: `borderRadius: 9`, `fontSize: "14px"`
  { ext: /\.(jsx|tsx|js|ts|vue|svelte|astro)$/, re: /\b(borderRadius|border\w+Radius|padding\w*|margin\w*|gap|rowGap|columnGap|fontSize)\s*:\s*(['"`]?\d+(?:\.\d+)?(?:px|rem)?['"`]?)/g },
  // tailwind arbitrary values: `rounded-[9px]`, `p-[5px]`, `text-[14px]`
  { ext: /\.(html|jsx|tsx|js|ts|vue|svelte|astro)$/, re: /\b(rounded(?:-[a-z]+)?|p[xytrbl]?|m[xytrbl]?|gap(?:-[xy])?|space-[xy]|text|leading)-\[(-?\d+(?:\.\d+)?(?:px|rem))\]/g },
  // SwiftUI literals: `.padding(13)`, `.padding(.horizontal, 10)`, `spacing: 6`, `cornerRadius: 18`, `.font(.system(size: 15))`
  { ext: /\.swift$/, re: /\.(padding)\(\s*(?:\.\w+\s*,\s*|\[[^\]]*\]\s*,\s*)?(\d+(?:\.\d+)?)\s*\)/g },
  { ext: /\.swift$/, re: /\b(spacing|cornerRadius)\s*:\s*(\d+(?:\.\d+)?)\b/g },
  { ext: /\.swift$/, re: /\.(cornerRadius)\(\s*(\d+(?:\.\d+)?)\s*\)/g },
  { ext: /\.swift$/, re: /\.system\(\s*(size)\s*:\s*(\d+(?:\.\d+)?)/g },
  // QML literals: `radius: 9`, `font.pixelSize: 14`, `anchors.margins: 8`
  { ext: /\.qml$/, re: /\b(radius|spacing|padding|\w+Padding|(?:anchors\.)?\w*[mM]argins?|font\.pixelSize|font\.pointSize)\s*:\s*(-?\d+(?:\.\d+)?)\s*(?=[;\n}]|$)/g },
];
const HEX = /(?<=["'`:\s(,=\[])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
// `rgb(255 0 170)`, `hsl(280, 100%, 60%)`; translucent ones (alpha < 1) are shadows and overlays, left alone
const COLOR_FN = /\b(rgba?|hsla?)\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?\s*(?:[,/]\s*([\d.]+)(%)?)?\s*\)/g;
// a color-bearing declaration (CSS or style object) whose value may hold named colors
const COLOR_PROP = /(?<![\w-])([\w-]*(?:color|background|border|outline|fill|stroke|shadow)[\w-]*)\s*:\s*([^;{}\n]+)/gi;
const NAMED = new Set("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen".split(" "));
const NAMED_HEX: Record<string, string> = { white: "#ffffff", black: "#000000" };
// tailwind palette classes: `bg-pink-500`, `from-indigo-500`; the palette is never the project's tokens
const TW_COLOR = /(?<![\w-])(?:bg|text|border(?:-[xytrbl])?|from|via|to|ring|fill|stroke|outline|decoration|divide|shadow|accent|caret|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)\b/g;

/** Colors on a line written as functions, names or tailwind classes, as [text, hex or null]. */
function colorLiterals(line: string, file: string): [string, string | null][] {
  const out: [string, string | null][] = [];
  for (const m of line.matchAll(COLOR_FN)) {
    const alpha = m[5] === undefined ? 1 : +m[5] / (m[6] ? 100 : 1);
    if (alpha < 1) continue;
    const [a, b, c] = [+m[2]!, +m[3]!, +m[4]!];
    out.push([m[0], m[1]!.startsWith("rgb") ? "#" + [a, b, c].map((x) => Math.round(Math.min(255, x)).toString(16).padStart(2, "0")).join("") : hslToHex(((a % 360) + 360) % 360, b, c)]);
  }
  if (/\.(css|scss|sass|less|html|vue|svelte|astro|jsx|tsx|js|ts)$/.test(file))
    for (const m of line.matchAll(COLOR_PROP))
      for (const w of m[2]!.replace(/\$\{[^}]*\}/g, "").matchAll(/(?<![\w.$-])[a-z]+(?![\w.(-])/gi))
        if (NAMED.has(w[0].toLowerCase())) out.push([w[0], NAMED_HEX[w[0].toLowerCase()] ?? null]);
  if (/\.(html|jsx|tsx|js|ts|vue|svelte|astro)$/.test(file)) for (const m of line.matchAll(TW_COLOR)) out.push([m[0], null]);
  return out;
}

const KIND_PATH: Record<Kind, RegExp> = { color: /color/i, radius: /radius|corner|round/i, type: /type|font|text|leading/i, space: /space|gap|pad|margin|inset/i };
/** The token path for a value, preferring one named for the property's kind. */
const pathFor = (ps: string[], kind: Kind) => ps.find((p) => KIND_PATH[kind].test(p)) ?? ps[0];

/** The closest token to n, from the property's own scale when the tokens have one. */
function nearest(n: number, kind: Kind, set: Set<number>, paths: Map<number, string[]>) {
  const all = [...set].filter((v) => v > 1);
  const own = all.filter((v) => paths.get(v)?.some((p) => KIND_PATH[kind].test(p)));
  return (own.length ? own : all).reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a), Infinity);
}

const IGNORE = "gusteau-ignore";
export type LintStats = { files: number; ignored: number };

/**
 * Hardcoded sizes and colors. Values that aren't tokens rank by kind; a literal that
 * copies a token's value ranks lowest (severity 0), since it drifts when the token changes.
 * Lines that define a value (QML properties, CSS custom properties) can repeat a token freely.
 */
export function lint(root: string, tokens: unknown, skip: string[] = [], seen: LintStats = { files: 0, ignored: 0 }, apart: string[] = []): Failure[] {
  const { numbers, colors, paths } = flattenTokens(tokens);
  const out: Failure[] = [];
  // `apart`: folders checked on their own, against their own tokens (a product's platforms)
  for (const file of walk(root).filter((f) => EXT.test(f) && !skip.includes(resolve(f)) && !apart.some((a) => resolve(f).startsWith(a + sep)) && !/\.(test|spec|d)\.[jt]sx?$/.test(f))) {
    const text = readText(file)!;
    if (text.slice(0, 200).includes(EXPORT_MARK)) continue;
    seen.files++;
    const lines = text.split("\n");
    if (text.slice(0, 200).includes(IGNORE + "-file")) { seen.ignored += lines.length; continue; }
    const rel = relative(root, file);
    let block = false, next = false;
    lines.forEach((raw, i) => {
      // a value the user chose on purpose (a brand mark, an OG image) is marked, and the marks are counted in the report
      const ignored = block || next || raw.includes(IGNORE) && !raw.includes(IGNORE + "-end");
      next = raw.includes(IGNORE + "-next-line");
      if (raw.includes(IGNORE + "-start")) block = true;
      if (raw.includes(IGNORE + "-end")) block = false;
      if (ignored) return void seen.ignored++;
      if (/^\s*(\/\/|\*|\/\*|<!--)/.test(raw)) return;
      // a value named in a trailing comment ("#7a6f63 was 4.28:1") is a note, not code; `://` in a URL is not a comment
      const line = raw.replace(/\/\*.*?(\*\/|$)|<!--.*?(-->|$)/g, "").replace(/(^|[^:])\/\/.*$/, "$1");
      const defines = /\bproperty\s+\w+\s+\w+\s*:|^\s*--[\w-]+\s*:/.test(line);
      const where = `${rel}:${i + 1}`;
      for (const { ext, re } of PATTERNS) {
        if (!ext.test(file)) continue;
        for (const m of line.matchAll(re)) {
          const kind = kindOf(m[1]);
          if (!kind) continue;
          for (const v of m[2].matchAll(/(-?\d+(?:\.\d+)?)(px|rem)?/g)) {
            if (/var\(|calc\(|%|\bem\b|vh|vw|auto/.test(m[2]) && !v[2]) continue;
            const n = Math.abs(+v[1] * (v[2] === "rem" ? 16 : 1));
            if (kind === "radius" && n >= 999) continue; // 999px / 9999px: a pill, the full rounding, not a size
            if (numbers.has(n)) {
              if (n > 1 && !defines) out.push({ severity: 0, rule: "values.tokens", where, message: `${m[1]} ${v[0]} copies a token value`, fix: `reference ${pathFor(paths.get(n)!, kind)}` });
              continue;
            }
            const near = nearest(n, kind, numbers, paths);
            out.push({ severity: SEVERITY[kind], rule: "values.tokens", where, message: `${m[1]} ${v[0]} isn't a token`, fix: Number.isFinite(near) ? `nearest token is ${near}` : undefined });
          }
        }
      }
      for (const m of line.matchAll(HEX)) {
        const hex = normalizeHex(m[0]);
        if (hex && !colors.has(hex)) out.push({ severity: 3, rule: "values.tokens", where, message: `color ${m[0]} isn't a token` });
      }
      for (const [text, hex] of colorLiterals(line, file))
        if (!hex || !colors.has(hex)) out.push({ severity: 3, rule: "values.tokens", where, message: `color ${text} isn't a token` });
    });
  }
  return out;
}

/** Where each rule is really checked, by id: saved rules.yaml files carry stale `check` fields, so they don't count. */
const IN_CODE = ["values.tokens", "shape.radius"];
const IN_TOKENS = ["spacing.grid", "type.families", "type.body", "type.leading", "color.contrast", "motion.duration", "touch.target"];
export type Coverage = { total: number; code: string[]; tokens: string[]; page: string[]; unchecked: string[] };

export function coverage(rules: Rule[]): Coverage {
  const ids = rules.map((r) => r.id), has = (list: string[]) => list.filter((id) => ids.includes(id));
  const [code, tokens, page] = [has(IN_CODE), has(IN_TOKENS), has(TASTE_RULES)];
  return { total: ids.length, code, tokens, page, unchecked: ids.filter((id) => ![...code, ...tokens, ...page].includes(id)) };
}

export type Report = { failures: Failure[]; coverage: Coverage; passed: boolean; scanned: LintStats };

export async function check(opts: { root?: string; tokens?: string; rules?: Rule[] } = {}): Promise<Report> {
  const root = resolve(opts.root ?? ".");
  const rules = opts.rules ?? rulesFor(loadRules(), loadKind(root), loadForm(root));
  const source = await loadTokenSource(opts.tokens, root);
  const failures: Failure[] = [];
  const scanned: LintStats = { files: 0, ignored: 0 };
  if (!source) failures.push({ severity: 3, rule: "values.tokens", where: root, message: "no tokens yet", fix: "run gusteau init" });
  else {
    // a platform's code is checked against its own tokens; a product's, without its platforms' folders
    const apart = platformOf(root) ? [] : platformRoots(root).map((p) => p.root);
    // the design sheet's own files hold stand-in values (sample data, frames); they aren't the app's
    const skip = [source.path, ...sheetFiles(root)];
    for (const dir of codeRoots(root)) failures.push(...lint(dir, source.values, skip, scanned, apart));
    if (!opts.tokens) failures.push(...validateTokens(source.values as any, rules));
  }
  // how it behaves, as far as code shows for certain
  const others = platformOf(root) ? [] : platformRoots(root).map((p) => p.root);
  for (const dir of codeRoots(root)) failures.push(...lintBehaviour(dir, sheetFiles(root), others));
  // the design sheet's gaps: a front end with no sheet, pieces of it the sheet doesn't show, items with no note,
  // and, once it has flows, what none of them walks through
  const sheet = audit(root);
  failures.push(...auditFailures(sheet), ...flowFailures(flows(root, sheet)));
  failures.sort((a, b) => b.severity - a.severity || a.where.localeCompare(b.where, undefined, { numeric: true }));
  return { failures, coverage: coverage(rules), passed: failures.length === 0, scanned };
}
