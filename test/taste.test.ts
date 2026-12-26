import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileBrief } from "../src/core/brief";
import { check } from "../src/core/check";
import { initProject } from "../src/core/init";
import { autoPromote, demote, effectivePrefs, learnFromProject, loadPrefs, observe, promote, replacePref } from "../src/core/prefs";
import { loadProject, saveProject } from "../src/core/project";
import { inbox, localTime, noteKind, reply, type Review } from "../src/core/review";
import { handleReview } from "../src/core/review-handler";
import { initSheet } from "../src/core/sheet";

const tmp = () => mkdtempSync(join(tmpdir(), "gusteau-"));
const project = (name: string) => {
  const root = tmp();
  saveProject({ name }, root);
  return root;
};
const put = (root: string, file: string, data: unknown) => {
  mkdirSync(join(root, file, ".."), { recursive: true });
  writeFileSync(join(root, file), typeof data === "string" ? data : JSON.stringify(data));
};
const at = (d: number) => `2026-11-${String(d).padStart(2, "0")}T10:00:00.000Z`;
const you = (text: string, d = 17) => ({ author: "you" as const, text, at: at(d) });
const claude = (text: string, d = 17) => ({ author: "claude" as const, text, at: at(d) });

beforeEach(() => { process.env.GUSTEAU_HOME = tmp(); });

describe("taste learning", () => {
  test("each note is evidence; saying it again makes it stronger", () => {
    const a = project("alpha");
    const first = observe({ says: "Fewer steps on every scale", topic: "scale.few", item: "tokens-space", quote: "way too many sizes, cut it down" }, a);
    expect(first.pref).toMatchObject({ scope: "project", strength: "lean", evidence: [expect.objectContaining({ project: "alpha", item: "tokens-space" })] });
    observe({ says: "Fewer steps on every scale", topic: "scale.few", item: "tokens-type", quote: "way too many sizes, cut it down" }, a);
    const third = observe({ supports: first.pref.id, item: "tokens-shape", quote: "way too many sizes, cut it down" }, a);
    expect(third.pref.evidence).toHaveLength(3);
    expect(third.pref.strength).toBe("strong");
    expect(loadPrefs("project", a)).toHaveLength(1);
    observe({ supports: first.pref.id, item: "tokens-tone", quote: "too many colours, simplify" }, a);
    expect(loadPrefs("project", a)[0]!.strength).toBe("hard");
  });

  test("a strong word makes it strong at once; a close match is offered instead of a duplicate", () => {
    const a = project("alpha");
    const p = observe({ says: "Ghost buttons, words alone", item: "atoms-buttons", quote: "not into these buttons, ghost ones feel better" }, a).pref;
    expect(p.strength).toBe("lean");
    const hate = observe({ says: "Inputs always carry placeholder text", item: "molecules-lines", quote: "hate this. every input needs a placeholder" }, a).pref;
    expect(hate.strength).toBe("strong");
    expect(observe({ says: "Buttons are ghost buttons", item: "atoms-icon-button" }, a).similar.map((s) => s.id)).toContain(p.id);
  });

  test("taste said for every project goes global at once", () => {
    const a = project("alpha");
    const p = observe({ says: "Build what the sketch shows; say what was invented", quote: "in general, build what i drew" }, a).pref;
    expect(p.scope).toBe("global");
    expect(effectivePrefs(tmp()).global.map((g) => g.says)).toContain(p.says);
  });

  test("a change of mind supersedes, and the brief carries only the new one", () => {
    const a = project("alpha");
    const old = observe({ says: "A ring of text around the logo", topic: "logo.ring", item: "organisms-ai" }, a).pref;
    const next = observe({ says: "The mark alone, no ring of text", topic: "logo.ring", item: "organisms-ai", quote: "nah take the ring of text off", replaces: old.id }, a);
    expect(next.superseded).toMatchObject({ id: old.id, status: "superseded", replacedBy: next.pref.id });
    expect(effectivePrefs(a).project.map((p) => p.says)).toEqual(["The mark alone, no ring of text"]);
    expect(compileBrief(a)).not.toContain("Circular text");
  });

  test("learn points out active prefs a new one likely contradicts, unless it says what it replaces", () => {
    const a = project("alpha");
    const old = observe({ says: "Accept is green and reject is red, always", quote: "always" }, a).pref;
    const next = observe({ says: "Accept and reject are uncoloured ghost marks; colour is for the diff itself" }, a);
    expect(next.conflicts.map((c) => c.id)).toEqual([old.id]);
    expect(observe({ says: "Tables have no zebra stripes" }, a).conflicts).toEqual([]);
    const b = project("beta");
    const o2 = observe({ says: "Every popup comes and goes with one plain quick fade (0.14s); none grows or drops open", topic: "motion.popup" }, b).pref;
    expect(observe({ says: "Popups open unhurried and even, about 0.22s with no fast start; a quick front-loaded fade reads as too snappy" }, b).conflicts.map((c) => c.id)).toEqual([o2.id]);
    const c = project("gamma");
    const o3 = observe({ says: "Accept is green and reject is red, always" }, c).pref;
    expect(observe({ says: "Accept and reject are muted", replaces: o3.id }, c).conflicts).toEqual([]);
  });

  test("sharing only filler words is no conflict", () => {
    const a = project("alpha");
    observe({ says: "It works the moment it's there: nothing else to install, no address to type, no account to set up first" }, a);
    observe({ says: "Loading shows how far along it is" }, a);
    expect(observe({ says: "Slow work never freezes the page: the one thing loading shows it, and everything else still works" }, a).conflicts).toEqual([]);
  });

  test("replacePref retires a kept pref for a newer kept one after the fact", () => {
    const a = project("alpha");
    const old = observe({ says: "Accept is green and reject is red, always" }, a).pref;
    const next = observe({ says: "Accept and reject are uncoloured ghost marks" }, a).pref;
    expect(effectivePrefs(a).project).toHaveLength(2);
    const r = replacePref(old.id, next.id, a);
    expect(r.old).toMatchObject({ status: "superseded", replacedBy: next.id });
    expect(effectivePrefs(a).project.map((p) => p.id)).toEqual([next.id]);
    expect(() => replacePref(old.id, "nope", a)).toThrow("no pref nope");
    expect(() => replacePref("nope", next.id, a)).toThrow("no pref nope");
    expect(() => replacePref(next.id, next.id, a)).toThrow();
  });

  test("going against a pref in its own project retires it", () => {
    const a = project("alpha");
    const p = observe({ says: "Text 14 in file rows", item: "molecules-file-row" }, a).pref;
    expect(observe({ against: p.id, item: "molecules-file-row", quote: "actually go back to 15" }, a).pref.status).toBe("superseded");
  });

  test("two projects agreeing make it global, and the reply can say so; demote undoes it for good", () => {
    const a = project("alpha"), b = project("beta");
    observe({ says: "Things animate in and out, never snap", topic: "motion.no-snap", item: "atoms-popover" }, a);
    expect(loadPrefs("global")).toEqual([]);
    const l = observe({ says: "Springs for everything that moves", topic: "motion.no-snap", item: "decision-springs" }, b);
    expect(l.promoted).toHaveLength(1);
    const g = l.promoted[0]!;
    expect(g).toMatchObject({ scope: "global", source: "promoted", from: ["alpha", "beta"] });
    expect(g.evidence).toHaveLength(2);
    // the project's copy steps aside in its brief for the global one
    expect(effectivePrefs(a).project).toEqual([]);
    expect(compileBrief(a)).toContain(`## How it looks\n- ${g.says}`);
    expect(demote(g.id)?.status).toBe("demoted");
    expect(autoPromote().promoted).toEqual([]);
    expect(effectivePrefs(a).project).toHaveLength(1);
    expect(promote(g.id)?.status).toBe("active");
  });

  test("a project that went against it holds the promotion back", () => {
    const a = project("alpha"), b = project("beta"), c = project("gamma");
    const no = observe({ says: "Borders on cards", topic: "cards.border", item: "x" }, c).pref;
    observe({ against: no.id, item: "x", quote: "no borders" }, c);
    observe({ says: "Borders on cards", topic: "cards.border" }, a);
    expect(observe({ says: "Cards have a border", topic: "cards.border" }, b).promoted).toEqual([]);
  });

  test("global taste two projects go against is demoted", () => {
    const g = observe({ says: "No shadows anywhere", quote: "in general no shadows" }, project("alpha")).pref;
    expect(g.scope).toBe("global");
    const b = project("beta"), c = project("gamma");
    const here = observe({ says: "Shadows give the windows depth", replaces: g.id, item: "spec-principles" }, b);
    expect(here.pref.overrides).toBe(g.id);
    expect(here.demoted).toEqual([]);
    expect(observe({ against: g.id, quote: "shadows do exist" }, c).demoted.map((d) => d.id)).toEqual([g.id]);
    expect(effectivePrefs(tmp()).global).toEqual([]);
  });

  test("learn --from-project no longer turns every note into a pref", () => {
    const root = tmp();
    put(root, "design/review.json", { items: { "atoms-buttons": { verdict: "approve", thread: [you("ooh nice!!!!"), you("l")] } } });
    expect([...learnFromProject(root)]).toEqual([]);
  });
});

describe("review", () => {
  const sample: Review = {
    items: {
      "atoms-buttons": { verdict: "change", thread: [you("not into these buttons, ghost ones feel better"), claude("Ghost now."), you("ooh nice!!!!", 18)] },
      "molecules-card": { verdict: "change", thread: [you("hover is way too dark"), you("l")] },
      "tokens-space": { verdict: "approve", thread: [you("way too many sizes, cut it down"), claude("Cut to five.")] },
    },
  };

  test("notes after the last reply are waiting; thanks and fragments are marked", () => {
    const root = project("alpha");
    put(root, "design/review.json", sample);
    const b = inbox(root);
    expect(b.items.map((i) => i.id)).toEqual(["atoms-buttons", "molecules-card"]);
    expect(b.items[0]!.notes).toEqual([expect.objectContaining({ text: "ooh nice!!!!", kind: "praise" })]);
    expect(b.items[1]!.notes.map((n) => n.kind)).toEqual([undefined, "fragment"]);
    expect(compileBrief(root)).toContain("2 items on the design sheet have notes waiting");
  });

  test("times are shown in this machine's time", () => {
    const d = new Date("2026-12-04T05:51:00.000Z");
    expect(localTime(d.toISOString())).toBe(`2026-12-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:51`);
    expect(localTime("not a date")).toBe("not a date");
  });

  test("thanks only when nothing follows it", () => {
    expect(noteKind("love this banner so much")).toBe("praise");
    expect(noteKind("Wonderful, genuinely great")).toBe("praise");
    expect(noteKind("looks great! maybe a touch taller though by default tho")).toBeUndefined();
    expect(noteKind("Love them. But make it animate in it's too snappy rn")).toBeUndefined();
    expect(noteKind("disappears")).toBeUndefined();
    expect(noteKind("l")).toBe("fragment");
  });

  test("a reply answers the thread; approval of what was changed confirms its pref", () => {
    const root = project("alpha");
    put(root, "design/review.json", sample);
    inbox(root);
    const ghost = observe({ says: "Ghost buttons, words alone", item: "atoms-buttons", quote: "ghost ones feel better" }, root).pref;
    reply("atoms-buttons", "Made them ghost buttons.", root, [ghost.id]);
    const file = join(root, "design/review.json");
    const r = JSON.parse(readFileSync(file, "utf8")) as Review;
    expect(r.items["atoms-buttons"]!.thread.at(-1)).toMatchObject({ author: "claude", text: "Made them ghost buttons." });
    expect(inbox(root).items.map((i) => i.id)).toEqual(["molecules-card"]);
    r.items["atoms-buttons"]!.verdict = "approve";
    r.items["atoms-buttons"]!.thread.push(you("Perfect", 19));
    writeFileSync(file, JSON.stringify(r));
    const b = inbox(root);
    expect(b.confirmed.map((p) => p.id)).toEqual([ghost.id]);
    expect(loadPrefs("project", root)[0]!.evidence).toHaveLength(3);
    // taken in once
    inbox(root);
    expect(loadPrefs("project", root)[0]!.evidence).toHaveLength(3);
  });

  test("the review file is where project.yaml says", () => {
    const root = project("alpha");
    put(root, "web/review.json", sample);
    saveProject({ review: "web/review.json" }, root);
    expect(inbox(root).file).toBe(join(root, "web/review.json"));
  });

  test("the endpoint keeps verdicts and notes, and leaves other routes alone", async () => {
    const file = join(tmp(), "design", "review.json");
    const post = (body: unknown) => handleReview(new Request("http://x/api/design/review", { method: "POST", body: JSON.stringify(body) }), file);
    expect(await handleReview(new Request("http://x/"), file)).toBeNull();
    await post({ id: "atoms-buttons", verdict: "change" });
    const r = await (await post({ id: "atoms-buttons", text: "  ghost please " }))!.json();
    expect(r.items["atoms-buttons"]).toMatchObject({ verdict: "change", thread: [{ author: "you", text: "ghost please" }] });
    expect((await (await post({ id: "atoms-buttons", verdict: "nonsense" }))!.json()).items["atoms-buttons"].verdict).toBeNull();
    expect((await handleReview(new Request("http://x/api/design/review", { method: "POST", body: "{}" }), file))!.status).toBe(400);
  });
});

describe("sheet", () => {
  test("the handler written into projects is the one sheet serve runs", () => {
    expect(readFileSync(join(import.meta.dir, "../templates/sheet/review-handler.ts.tmpl"), "utf8")).toBe(readFileSync(join(import.meta.dir, "../src/core/review-handler.ts"), "utf8"));
  });

  for (const stack of ["react-bun", "html"] as const)
    test(`${stack}: written to the tokens, and held to them`, async () => {
      const root = tmp();
      initProject(root, "a calm notes app called Quill");
      const s = initSheet(root, { stack });
      expect(existsSync(s.sheet)).toBe(true);
      expect(readFileSync(s.sheet, "utf8")).toContain("Quill design sheet");
      // the sheet loads the fonts init chose, so it draws in them
      const fonts = readFileSync(join(root, "design", "fonts.css"), "utf8");
      const t = JSON.parse(readFileSync(join(root, ".gusteau", "tokens.json"), "utf8"));
      expect(fonts).toContain(`family=${t.font.heading.replace(/ /g, "+")}`);
      expect(readFileSync(s.sheet, "utf8")).toContain("fonts.css");
      expect(loadProject(root)).toMatchObject({ review: "design/review.json", sheet: stack === "react-bun" ? "design/Design.tsx" : "design/sheet.html" });
      expect(initSheet(root, { stack }).kept.length).toBeGreaterThan(0);
      // the sheet's own frame passes check: it is held to the same tokens
      expect((await check({ root })).failures).toEqual([]);
      expect(compileBrief(root)).toContain(`on the design sheet (design/${stack === "react-bun" ? "Design.tsx" : "sheet.html"})`);
    });
});

// a real review, when one is named: GUSTEAU_REAL_REVIEW=<path to a review.json> bun test
const REAL = process.env.GUSTEAU_REAL_REVIEW ?? "";
describe.if(!!REAL && existsSync(REAL))("a real review", () => {
  test("is read whole; its notes wait for the agent instead of becoming prefs", () => {
    const root = project("real");
    put(root, "design/review.json", readFileSync(REAL, "utf8"));
    const items = Object.keys(JSON.parse(readFileSync(REAL, "utf8")).items);
    const b = inbox(root);
    expect(b.items.length).toBeLessThanOrEqual(items.length);
    for (const i of b.items) expect(i.notes.every((n) => n.author === "you")).toBe(true);
    expect(loadPrefs("project", root)).toEqual([]);
  });
});
