import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { normalizeHex } from "./color";
import { loadForm, loadKind, rulesFor, type Kind } from "./kind";
import { effectivePrefs, type Pref, type Strength } from "./prefs";
import { loadRules, rule, type Rule } from "./rules";
import { loadTokens, type Tokens } from "./tokens";

/** What a rendered page shows, measured in the browser. */
export type Metrics = {
  url: string; width: number;
  actions: number; primary: number; primaryAboveFold: number;
  accentUses: number | null; hues: number; colors: number;
  caps: number; bangs: number; heavy: number;
  whitespace: number; maxGap: number;
  lowContrast: { text: string; ratio: number; floor: number }[];
  longLines: { text: string; chars: number }[];
  examples: { caps: string[]; primary: string[] };
  /** How it behaves, as far as a page shows without anything being pressed. */
  behaves: Behaves;
};
export type Behaves = {
  /** How much what was already drawn moved while it loaded (the browser's layout-shift score). */
  shift: number;
  /** How far the page runs past the window's side, in px. */
  sideways: number;
  /** Things that act on a click and that the keyboard can't reach. */
  unreachable: string[];
  /** Fields nothing names: no label, no aria-label, no placeholder; and fields with no placeholder. */
  nameless: string[]; bareFields: string[];
  /** Buttons and links whose own words run onto a second line. */
  wrapped: string[];
  /** Buttons that look the same with the pointer on them; null where nothing hovers (a phone). */
  still: string[] | null; hovered: number;
};

/** Runs inside the page. Self-contained: playwright sends its source text. */
function measure({ accent, floor, measureMax }: { accent: string | null; floor: number; measureMax: number }) {
  type C = { r: number; g: number; b: number; a: number };
  const parse = (s: string): C | null => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r: p[0]!, g: p[1]!, b: p[2]!, a: p.length > 3 ? p[3]! : 1 };
  };
  const key = (c: C) => `${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)}`;
  const lum = (c: C) => [c.r, c.g, c.b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const ratio = (a: C, b: C) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
  const over = (top: C, under: C): C => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const bgOf = (el: Element | null): C => {
    const layers: C[] = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    return layers.reverse().reduce((under, c) => over(c, under), { r: 255, g: 255, b: 255, a: 1 });
  };
  const hue = (c: C) => {
    const [r, g, b] = [c.r / 255, c.g / 255, c.b / 255];
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (s < 0.3 || l < 0.12 || l > 0.92) return null;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round(((h * 60 + 360) % 360) / 30) % 12;
  };
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && +s.opacity > 0;
  };
  const ownText = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
  const accentC = accent ? parse(`rgb(${parseInt(accent.slice(1, 3), 16)},${parseInt(accent.slice(3, 5), 16)},${parseInt(accent.slice(5, 7), 16)})`) : null;
  const isAccent = (c: C | null) => !!(c && accentC && c.a > 0.5 && key(c) === key(accentC));

  const cell = 8, W = document.documentElement.clientWidth, H = Math.max(document.documentElement.scrollHeight, innerHeight);
  const cols = Math.ceil(W / cell), rows = Math.ceil(H / cell), ink = new Uint8Array(cols * rows);
  const mark = (r: DOMRect) => {
    const [x0, y0] = [Math.max(0, Math.floor((r.left + scrollX) / cell)), Math.max(0, Math.floor((r.top + scrollY) / cell))];
    const [x1, y1] = [Math.min(cols, Math.ceil((r.right + scrollX) / cell)), Math.min(rows, Math.ceil((r.bottom + scrollY) / cell))];
    for (let y = y0; y < y1; y++) ink.fill(1, y * cols + x0, y * cols + x1);
  };

  const out = { actions: 0, primary: 0, primaryAboveFold: 0, accentUses: accentC ? 0 : null as number | null, caps: 0, bangs: 0, heavy: 0, lowContrast: [] as { text: string; ratio: number; floor: number }[], longLines: [] as { text: string; chars: number }[], examples: { caps: [] as string[], primary: [] as string[] } };
  const colors = new Set<string>(), hues = new Set<number>();
  const addColor = (c: C | null) => { if (!c || c.a < 0.5) return; colors.add(key(c)); const h = hue(c); if (h !== null) hues.add(h); };

  for (const el of [...document.body.querySelectorAll("*")].filter(visible)) {
    const s = getComputedStyle(el), text = ownText(el);
    const bg = parse(s.backgroundColor), fg = parse(s.color);
    const border = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none" ? parse(s.borderTopColor) : null;
    addColor(bg); addColor(border); if (text) addColor(fg);
    for (const m of s.backgroundImage.matchAll(/rgba?\([^)]+\)/g)) addColor(parse(m[0]));
    if (out.accentUses !== null && (isAccent(bg) || isAccent(border) || (text && isAccent(fg)))) out.accentUses++;

    const buttonish = el.matches("button, [role=button], input[type=submit], input[type=button]") || (el.matches("a") && ((bg?.a ?? 0) > 0 || !!border));
    if (buttonish) {
      out.actions++;
      mark(el.getBoundingClientRect());
      const under = bgOf(el.parentElement);
      if (bg && bg.a > 0.5 && (isAccent(bg) || ratio(over(bg, under), under) >= 3)) {
        out.primary++;
        if (el.getBoundingClientRect().top + scrollY < innerHeight) out.primaryAboveFold++;
        out.examples.primary.push(((el as HTMLElement).innerText || el.getAttribute("value") || "").trim().slice(0, 30));
      }
    }
    if (el.matches("img, svg, video, canvas, input, select, textarea")) mark(el.getBoundingClientRect());
    // a filled box you can see as a block (a badge, a banner) is ink; a faint surface tint is not
    else if (bg && bg.a > 0.5 && !buttonish) { const u = bgOf(el.parentElement); if (ratio(over(bg, u), u) >= 1.5) mark(el.getBoundingClientRect()); }
    if (!text) continue;

    const letters = text.replace(/[^A-Za-z]/g, "");
    if ((s.textTransform === "uppercase" && letters.length >= 2) || (letters.length >= 4 && letters === letters.toUpperCase())) {
      out.caps++;
      out.examples.caps.push(text.slice(0, 30));
    }
    if (parseInt(s.fontWeight) >= 800) out.heavy++;
    if (fg) {
      const size = parseFloat(s.fontSize), bold = parseInt(s.fontWeight) >= 700;
      const min = size >= 24 || (size >= 18.66 && bold) ? Math.min(3, floor) : floor;
      const under = bgOf(el), r = ratio(over(fg, under), under);
      if (r < min) out.lowContrast.push({ text: text.slice(0, 40), ratio: Math.round(r * 100) / 100, floor: min });
    }
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent ?? "";
    if (!t.trim() || !n.parentElement || !visible(n.parentElement) || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName)) continue;
    out.bangs += (t.match(/!/g) ?? []).length;
    range.selectNodeContents(n);
    const lines = [...range.getClientRects()].filter((r) => r.width > 0);
    lines.forEach(mark);
    const chars = t.replace(/\s+/g, " ").trim().length;
    if (lines.length >= 3 && chars / lines.length > measureMax) out.longLines.push({ text: t.trim().slice(0, 40), chars: Math.round(chars / lines.length) });
  }

  // whitespace and the largest empty band, inside the box the content occupies
  let [minR, maxR, minC, maxC, filled] = [rows, -1, cols, -1, 0];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (ink[y * cols + x]) { filled++; minR = Math.min(minR, y); maxR = Math.max(maxR, y); minC = Math.min(minC, x); maxC = Math.max(maxC, x); }
  let [gap, run] = [0, 0];
  for (let y = minR; y <= maxR; y++) {
    const empty = !ink.subarray(y * cols, (y + 1) * cols).some(Boolean);
    run = empty ? run + 1 : 0;
    gap = Math.max(gap, run);
  }
  const box = maxR < 0 ? 1 : (maxR - minR + 1) * (maxC - minC + 1);
  return { ...out, hues: hues.size, colors: colors.size, whitespace: Math.round((1 - filled / box) * 100) / 100, maxGap: gap * cell };
}

/** Runs inside the page: what it shows of how it behaves. Marks the buttons to hover. */
function behaves() {
  const visible = (el: Element) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && +s.opacity > 0; };
  const name = (el: Element) => ((el as HTMLElement).innerText || el.getAttribute("aria-label") || el.getAttribute("title") || el.getAttribute("name") || (typeof el.className === "string" && el.className ? "." + el.className.split(" ")[0] : el.tagName.toLowerCase())).replace(/\s+/g, " ").trim().slice(0, 30);
  const CONTROL = "a[href], button, input, select, textarea, label, summary, [role], [tabindex], [contenteditable], option, video, audio";
  const unreachable: string[] = [];
  for (const el of document.body.querySelectorAll("*")) {
    // the outermost thing that shows a hand, with no control in or around it
    if (getComputedStyle(el).cursor !== "pointer" || (el.parentElement && getComputedStyle(el.parentElement).cursor === "pointer")) continue;
    if (visible(el) && !el.closest(CONTROL) && !el.querySelector(CONTROL)) unreachable.push(name(el));
  }
  const nameless: string[] = [], bareFields: string[] = [];
  for (const el of document.body.querySelectorAll<HTMLInputElement>("input, textarea, select")) {
    if (!visible(el) || /^(hidden|submit|button|reset|image)$/.test(el.type)) continue;
    const typed = !/^(checkbox|radio|range|color|file|select-one|select-multiple|date|time|datetime-local|month|week)$/.test(el.type);
    const said = (el.labels?.length ?? 0) > 0 || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.title;
    if (!said && !el.placeholder) nameless.push(el.name || el.id || `${el.tagName.toLowerCase()} ${el.type}`);
    if (typed && !el.placeholder) bareFields.push(el.name || el.id || el.type);
  }
  const wrapped: string[] = [];
  let k = 0;
  for (const el of document.body.querySelectorAll<HTMLElement>("button, [role=button], a, [role=tab]")) {
    if (!visible(el)) continue;
    const button = el.matches("button, [role=button], [role=tab]");
    const text = el.innerText?.trim() ?? "";
    // its own words, one run of text on two lines; a card made of several lines isn't a label
    if (text && text.length < 60 && !text.includes("\n") && (button || getComputedStyle(el).display !== "inline")) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.trim()) continue;
        range.selectNodeContents(n);
        if (new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top))).size > 1) { wrapped.push(name(el)); break; }
      }
    }
    if (button && !(el as HTMLButtonElement).disabled && el.getAttribute("aria-disabled") !== "true" && k < 24) el.setAttribute("data-gusteau-hover", String(k++));
  }
  const W = document.documentElement;
  return { sideways: Math.max(0, W.scrollWidth - W.clientWidth), unreachable, nameless, bareFields, wrapped, shift: Math.round(((window as any).__gusteauShift ?? 0) * 1000) / 1000, names: [...document.querySelectorAll("[data-gusteau-hover]")].map(name) };
}

/** Which buttons look no different with the pointer on them. Only the pointer moves: nothing is pressed. */
async function hoverless(page: import("playwright-core").Page, names: string[]): Promise<{ still: string[]; hovered: number }> {
  const still: string[] = [];
  let hovered = 0;
  for (const [i, name] of names.entries()) {
    const at = page.locator(`[data-gusteau-hover="${i}"]`);
    try {
      await at.scrollIntoViewIfNeeded({ timeout: 500 });
      const b = await at.boundingBox();
      if (!b) continue;
      const pad = 6, view = page.viewportSize()!;
      const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
      const clip = { x, y, width: Math.min(view.width - x, b.width + 2 * pad), height: Math.min(view.height - y, b.height + 2 * pad) };
      if (clip.width <= 0 || clip.height <= 0) continue;
      await page.mouse.move(0, 0);
      await page.waitForTimeout(40);
      const before = await page.screenshot({ clip });
      await at.hover({ timeout: 500, trial: false });
      await page.waitForTimeout(260);
      hovered++;
      if (before.equals(await page.screenshot({ clip }))) still.push(name);
    } catch { /* covered by something, or gone: not measured */ }
  }
  return { still, hovered };
}

/** Render a page (file or URL) headless and measure it. */
export async function render(target: string, opts: { width?: number; height?: number; accent?: string; floor?: number; measureMax?: number; hover?: boolean } = {}): Promise<Metrics> {
  const { width = 1280, height = 800 } = opts;
  let pw: typeof import("playwright-core");
  try { pw = await import("playwright-core"); } catch { throw new Error("taste renders the page with playwright-core: bun add playwright-core"); }
  const isUrl = /^(https?|file|data):/.test(target);
  if (!isUrl && !existsSync(target)) throw new Error(`no such page: ${target}`);
  const url = isUrl ? target : pathToFileURL(resolve(target)).href;
  const browser = await pw.chromium.launch().catch(() => pw.chromium.launch({ channel: "chrome" })).catch(() => {
    throw new Error("taste needs a browser: run `bunx playwright install chromium`, or install Google Chrome");
  });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    // how much moves while it loads, counted from the first paint
    await page.addInitScript(() => {
      (window as any).__gusteauShift = 0;
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) (window as any).__gusteauShift += e.value; }).observe({ type: "layout-shift", buffered: true }); } catch { /* not in this browser */ }
    });
    // a page still loading after 15s is measured as it stands; one that can't load is an error
    await page.goto(url, { waitUntil: "load", timeout: 15000 }).catch((e: Error) => { if (e.name !== "TimeoutError") throw new Error(`could not load ${url}: ${e.message.split("\n")[0]}`); });
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    const accent = opts.accent ? normalizeHex(opts.accent) : null;
    const m = await page.evaluate(measure, { accent, floor: opts.floor ?? 4.5, measureMax: opts.measureMax ?? 75 });
    await page.waitForTimeout(300); // what arrives just after the load moves things too
    const { names, ...b } = await page.evaluate(behaves);
    const h = opts.hover === false ? { still: null, hovered: 0 } : await hoverless(page, names);
    return { url, width, ...m, behaves: { ...b, ...h } };
  } finally {
    await browser.close();
  }
}

export type Finding = { severity: number; from: string; message: string };
/** `atmosphere` limits are the ones a marketing page trades away: color and depth, not caps or shouting. */
type Limit = { metric: string; atmosphere?: boolean; ok: (m: Metrics) => boolean; says: (m: Metrics) => string };

const list = (xs: string[]) => xs.slice(0, 3).map((x) => `"${x}"`).join(", ") + (xs.length > 3 ? ", …" : "");

/** The limits a preference asks for, found by its words. */
const ASKS: { words: RegExp; limits: (t: Tokens | null) => Limit[] }[] = [
  {
    words: /\b(quiet|loud|calm|confiden|restrain|understat|subtle|shout|sentence case)/i,
    limits: () => [
      { metric: "caps", ok: (m) => m.caps === 0, says: (m) => `${m.caps} elements in all caps: ${list(m.examples.caps)}` },
      { metric: "bangs", ok: (m) => m.bangs === 0, says: (m) => `${m.bangs} exclamation marks` },
      { metric: "heavy", ok: (m) => m.heavy === 0, says: (m) => `${m.heavy} text elements at weight 800 or more` },
      { metric: "accentUses", atmosphere: true, ok: (m) => m.accentUses === null || m.accentUses <= 3, says: (m) => `the accent is on ${m.accentUses} elements; 3 at most keeps it for what matters` },
    ],
  },
  {
    words: /\b(breath|room|spacious|airy|generous|cramp|whitespace|white space)/i,
    limits: (t) => {
      const gap = 3 * (t?.type.body ?? 16);
      return [
        { metric: "whitespace", ok: (m) => m.whitespace >= 0.6, says: (m) => `${Math.round(m.whitespace * 100)}% of the content area is empty; 60% or more gives room` },
        { metric: "maxGap", ok: (m) => m.maxGap >= gap, says: (m) => `the widest space between groups is ${m.maxGap}px; at least one section break of ${gap}px (3× the body size)` },
      ];
    },
  },
  {
    words: /\b(remove|fewer|one main action|extra button|only what|declutter|clutter)/i,
    limits: () => [
      { metric: "primary", ok: (m) => m.primary <= 1, says: (m) => `${m.primary} filled actions: ${list(m.examples.primary)}; one main action` },
      { metric: "actions", ok: (m) => m.actions <= 4, says: (m) => `${m.actions} buttons in all; 4 at most` },
    ],
  },
  {
    words: /\b(responds?|reacts?)\b|\bresponse\b|lights? up/i,
    limits: () => [{ metric: "still", ok: (m) => !m.behaves.still?.length, says: (m) => stillSays(m) }],
  },
  {
    words: /nothing .*\b(moves?|shifts?|jumps?)\b|\bno (layout )?shifts?\b|never (moves?|shifts?|jumps?|pushes)/i,
    limits: () => [{ metric: "shift", ok: (m) => m.behaves.shift <= 0.02, says: (m) => shiftSays(m) }],
  },
  {
    words: /\b(wraps?|second line|two lines|one line)\b/i,
    limits: () => [{ metric: "wrapped", ok: (m) => !m.behaves.wrapped.length, says: (m) => `${m.behaves.wrapped.length} labels run onto a second line: ${list(m.behaves.wrapped)}` }],
  },
  {
    words: /\bplaceholders?\b/i,
    limits: () => [{ metric: "bareFields", ok: (m) => !m.behaves.bareFields.length, says: (m) => `${m.behaves.bareFields.length} fields with no placeholder: ${list(m.behaves.bareFields)}` }],
  },
];
const stillSays = (m: Metrics) => `${m.behaves.still!.length} of ${m.behaves.hovered} buttons look the same with the pointer on them: ${list(m.behaves.still!)}`;
const shiftSays = (m: Metrics) => `what was already drawn moves while the page loads (layout shift ${m.behaves.shift})`;

const RANK: Record<Strength, number> = { hard: 3, strong: 2, lean: 1 };

/** Findings for a measured page: from the user's preferences (by their words) and from the rules. A marketing page may use more color for atmosphere. */
export function scoreTaste(m: Metrics, prefs: Pref[], rules: Rule[], tokens: Tokens | null, kind: Kind = "product"): Finding[] {
  const out: Finding[] = [];
  const seen = new Set<string>();
  for (const p of prefs)
    for (const ask of ASKS.filter((a) => a.words.test(p.says)))
      for (const l of ask.limits(tokens).filter((l) => !(l.atmosphere && kind === "marketing")))
        if (!seen.has(l.metric) && !l.ok(m)) { seen.add(l.metric); out.push({ severity: RANK[p.strength], from: `${p.id} "${p.says.split(/[:.]/)[0]}"`, message: l.says(m) }); }
  if (rule(rules, "ux.goal") && m.primaryAboveFold > 1 && !seen.has("primary"))
    out.push({ severity: 2, from: "ux.goal", message: `${m.primaryAboveFold} filled actions in the first screen: ${list(m.examples.primary)}` });
  if (rule(rules, "color.accent") && kind !== "marketing") {
    const max = rule(rules, "color.accent")!.max ?? 1;
    if (m.hues > max) out.push({ severity: 2, from: "color.accent", message: `${m.hues} saturated hues on the page; ${max} accent` });
  }
  const floor = rule(rules, "color.contrast");
  if (floor && m.lowContrast.length)
    out.push({ severity: 3, from: "color.contrast", message: `${m.lowContrast.length} text elements under contrast: ${m.lowContrast.slice(0, 3).map((c) => `"${c.text}" ${c.ratio}:1`).join(", ")}` });
  if (rule(rules, "type.measure") && m.longLines.length)
    out.push({ severity: 1, from: "type.measure", message: `${m.longLines.length} paragraphs run past ${rule(rules, "type.measure")!.max} characters a line: ${m.longLines.slice(0, 2).map((l) => `"${l.text}" ${l.chars}`).join(", ")}` });
  // how it behaves: what is wrong whoever it is for
  const b = m.behaves;
  if (b.unreachable.length) out.push({ severity: 2, from: "ux.keyboard", message: `${b.unreachable.length} things act on a click and the keyboard can't reach them: ${list(b.unreachable)}` });
  if (b.nameless.length) out.push({ severity: 2, from: "ux.enter", message: `${b.nameless.length} fields say nothing about what goes in: ${list(b.nameless)}` });
  if (b.sideways > 1) out.push({ severity: 2, from: "ux.sideways", message: `the page runs ${b.sideways}px past the window's side` });
  if (b.shift > 0.1 && !seen.has("shift")) out.push({ severity: 2, from: "ux.shift", message: shiftSays(m) });
  if (rule(rules, "ux.feedback") && b.still?.length && !seen.has("still")) out.push({ severity: 1, from: "ux.feedback", message: stillSays(m) });
  return out.sort((a, b) => b.severity - a.severity);
}

export const TASTE_RULES = ["ux.feedback", "ux.goal", "color.accent", "color.contrast", "type.measure"];

export type TasteReport = { metrics: Metrics; findings: Finding[]; passed: boolean };

export async function taste(target: string, opts: { root?: string; width?: number } = {}): Promise<TasteReport> {
  const tokens = loadTokens(opts.root);
  const kind = loadKind(opts.root);
  const form = loadForm(opts.root);
  const rules = rulesFor(loadRules(), kind, form);
  const { global, type, project, platform } = effectivePrefs(opts.root, kind);
  // a mobile platform is measured at a phone's width
  const metrics = await render(target, { width: opts.width ?? (form === "mobile" ? 390 : undefined), accent: tokens?.color.accent, floor: rule(rules, "color.contrast")?.min, measureMax: rule(rules, "type.measure")?.max, hover: form !== "mobile" });
  const findings = scoreTaste(metrics, [...platform, ...project, ...type, ...global], rules, tokens, kind);
  return { metrics, findings, passed: findings.length === 0 };
}

const n = (k: number | null, one: string, many = one + "s") => `${k ?? "?"} ${k === 1 ? one : many}`;

export function formatTaste(r: TasteReport): string {
  const m = r.metrics;
  const lines = r.findings.map((f) => `[${f.severity}] ${f.message}  (${f.from})`);
  lines.push(`measured: ${n(m.actions, "button")} (${m.primary} filled, ${m.primaryAboveFold} in the first screen), accent on ${n(m.accentUses, "element")}, ${n(m.hues, "saturated hue")}, ${n(m.colors, "color")}, ${m.caps} all caps, ${m.bangs} "!", ${Math.round(m.whitespace * 100)}% empty, widest gap ${m.maxGap}px`);
  const b = m.behaves;
  lines.push(`behaves: ${b.still ? `${b.hovered - b.still.length} of ${b.hovered} buttons answer the pointer` : "no hover on this form"}, layout shift ${b.shift}, ${n(b.unreachable.length, "thing")} the keyboard can't reach, ${n(b.nameless.length, "unnamed field")}, ${n(b.wrapped.length, "wrapped label")}${b.sideways ? `, ${b.sideways}px too wide` : ""}`);
  lines.push(r.passed ? "passed" : `${r.findings.length} failing`);
  return lines.join("\n");
}
