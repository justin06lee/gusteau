import { relative, resolve, sep } from "node:path";
import { openingTag } from "./audit";
import { readText, walk } from "./store";
import type { Failure } from "./tokens";

/**
 * What code alone shows of how a front end behaves, and shows for certain: the browser's own blocking dialogs, and
 * things only a mouse can use. Everything less certain is a question (`gusteau flows`) or measured on the page
 * (`gusteau taste`).
 */
const EXT = /\.(jsx|tsx|js|ts|vue|svelte|astro|html)$/;
const IGNORE = "gusteau-ignore";
const DIALOG = /(?<![\w.$])(?:(?:window|globalThis)\.)?(alert|confirm|prompt)\((?!\?)/g;
const CLICKS = /<(div|span|li|img|p|section|article|tr|td|figure|i|b|small)\b/g;

export function lintBehaviour(root: string, skip: string[] = [], apart: string[] = []): Failure[] {
  const out: Failure[] = [];
  for (const file of walk(root).filter((f) => EXT.test(f) && !skip.includes(resolve(f)) && !apart.some((a) => resolve(f).startsWith(a + sep)) && !/\.(test|spec|d|config)\.[jt]sx?$/.test(f))) {
    const raw = readText(file)!;
    if (raw.slice(0, 200).includes(IGNORE + "-file")) continue;
    const lines = raw.split("\n");
    // comments blanked in place, so what is found keeps its line
    const text = raw.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (c, a) => a + " ".repeat(c.length - a.length));
    const where = (at: number) => text.slice(0, at).split("\n").length;
    const ignored = (n: number) => {
      if (lines[n - 1]?.includes(IGNORE) || lines[n - 2]?.includes(IGNORE + "-next-line")) return true;
      const open = lines.slice(0, n).findLastIndex((l) => l.includes(IGNORE + "-start"));
      return open >= 0 && !lines.slice(open, n).some((l) => l.includes(IGNORE + "-end"));
    };
    const add = (at: number, f: Omit<Failure, "where">) => { const n = where(at); if (!ignored(n)) out.push({ ...f, where: `${relative(root, file)}:${n}` }); };
    for (const m of text.matchAll(DIALOG)) {
      // the app's own function by that name is the app's own dialog
      if (!/window|globalThis/.test(m[0]) && new RegExp(`\\b(?:function|const|let|var)\\s+(?:\\{[^}]*\\b)?${m[1]}\\b|\\bimport\\b[^;]*\\b${m[1]}\\b|[({,]\\s*${m[1]}\\s*[,})=:]`).test(text)) continue;
      if (/function\s+$/.test(text.slice(Math.max(0, m.index! - 12), m.index!)) || /^\s*(?:\)\s*\{|\w+\??\s*:\s*\w)/.test(text.slice(m.index! + m[0].length))) continue; // a method of that name
      add(m.index!, { severity: 2, rule: "ux.native-dialog", message: `${m[1]}() is the browser's own dialog: it stops everything and can't look like the app`, fix: "the app's own dialog, or do it at once and offer undo" });
    }
    if (/\.(ts|js)$/.test(file)) continue;
    for (const m of text.matchAll(CLICKS)) {
      const tag = openingTag(text, m.index!);
      const click = /\bon-?click=|\bonClick=|\bon:click\b|@click\b/i.exec(tag);
      if (!click) continue;
      // reachable, said to be something else, hidden from everyone but the mouse on purpose, or only stopping the click
      if (/\brole=|\btab-?index=|\bonKey|\bon:key|@key|\baria-hidden|\{\.\.\./i.test(tag) || /click(?:=\{?["']?)?\s*\(?\w*\)?\s*=>\s*\w+\.stopPropagation\(\)\s*[}"']/i.test(tag) || /click\.(stop|self)/.test(tag) || /class(?:Name)?=[^>]*\b[\w-]*(?:overlay|scrim|backdrop)/i.test(tag)) continue;
      add(m.index!, { severity: 1, rule: "ux.keyboard", message: `a <${m[1]}> that acts on a click, which a keyboard can't reach`, fix: "a <button> (or a link), with the same look" });
    }
  }
  return out;
}
