import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { compileBrief } from "../src/core/brief";
import { initProject } from "../src/core/init";
import { keepLike, listProjects, tasteOf } from "../src/core/like";
import { cleanPrompt, collect, designScore, mine, projectOf, relayed } from "../src/core/mine";
import { editPref, effectivePrefs, forgetPref, loadPrefs, observe } from "../src/core/prefs";
import { findProject, knownProjects, loadProject, profileRoot, projectByName, pruneProjects, register } from "../src/core/project";
import { addPlatform } from "../src/core/platform";
import { addRejection, effectiveRejections, forgetRejection, loadRejections } from "../src/core/rejections";
import { loadTokens } from "../src/core/tokens";
import { loadTypes, saveType, setType, typeFrom, typeOf } from "../src/core/types";

const tmp = () => mkdtempSync(join(tmpdir(), "gusteau-"));
const put = (root: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); }
};
/** A project of a type, by name. */
function project(name: string, type?: string) {
  const root = join(tmp(), name);
  mkdirSync(root, { recursive: true });
  initProject(root, `a thing called ${name}`, { name, type });
  return root;
}

beforeEach(() => {
  process.env.GUSTEAU_HOME = tmp();
  process.env.GUSTEAU_MYC = join(tmp(), "no-myc");
});

describe("types: what the user is making", () => {
  test("a starter set, the user's own added to it, read from a request", () => {
    expect(loadTypes().map((t) => t.name)).toEqual(["website", "app", "terminal"]);
    saveType({ name: "Harness", is: "An agent harness: chat, tool runs, sessions.", words: ["harness", "agent ui"] });
    expect(loadTypes().map((t) => t.name)).toEqual(["website", "app", "terminal", "harness"]);
    expect(typeFrom("a landing page for a gym")?.name).toBe("website");
    expect(typeFrom("a desktop harness for coding agents")?.name).toBe("harness");
    expect(typeFrom("something else entirely")).toBeUndefined();
    expect(() => saveType({ name: "game", is: "" })).toThrow(/say what a game is/);
  });

  test("init takes the type from the request or --type; a type brings its kind; a platform can have its own", () => {
    const site = join(tmp(), "gym");
    mkdirSync(site);
    expect(initProject(site, "a landing page for a climbing gym")).toMatchObject({ type: "website", kind: "marketing" });
    saveType({ name: "harness", is: "An agent harness." });
    const h = project("quill", "harness");
    expect(typeOf(h)).toBe("harness");
    expect(() => setType("nope", h)).toThrow(/the types are website, app, terminal, harness/);
    expect(compileBrief(h)).toContain("Type: harness. An agent harness.");
    expect(compileBrief(project("plain"))).toContain("This project has no type yet");
  });

  test("type taste applies to every project of the type, and only those", () => {
    saveType({ name: "harness", is: "An agent harness." });
    const a = project("quill", "harness"), b = project("atlas", "harness"), site = project("blog", "website");
    observe({ says: "Tool runs fold into one quiet line", scope: "type", topic: "tools.fold" }, a);
    expect(loadPrefs("type", a)[0]).toMatchObject({ scope: "type", type: "harness" });
    expect(effectivePrefs(b).type.map((p) => p.says)).toEqual(["Tool runs fold into one quiet line"]);
    expect(effectivePrefs(site).type).toEqual([]);
    expect(compileBrief(b)).toContain("## For every harness\n- Tool runs fold into one quiet line");
    expect(compileBrief(site)).not.toContain("Tool runs fold");
    // a type's taste can be recorded from anywhere by naming the type
    observe({ says: "A site leads with one sentence", scope: "type", type: "website" }, a);
    expect(effectivePrefs(site).type.map((p) => p.says)).toEqual(["A site leads with one sentence"]);
    expect(() => observe({ says: "x", scope: "type" }, project("untyped"))).toThrow(/needs a type/);
    // rejections follow the same split
    addRejection({ tried: "a sparkles icon for skills", scope: "type", source: "manual" }, a);
    expect(effectiveRejections(b).map((r) => r.tried)).toEqual(["a sparkles icon for skills"]);
    expect(effectiveRejections(site)).toEqual([]);
  });

  test("two projects of one type agreeing is that type's taste; across types it is global; two types agreeing is global", () => {
    saveType({ name: "harness", is: "An agent harness." });
    const a = project("quill", "harness"), b = project("atlas", "harness"), site = project("blog", "website");
    observe({ says: "Menus are glass", topic: "material.glass" }, a);
    const l = observe({ says: "Menus are glass", topic: "material.glass" }, b);
    expect(l.promoted.map((p) => [p.scope, p.type, p.from])).toEqual([["type", "harness", ["quill", "atlas"]]]);
    expect(loadPrefs("global")).toEqual([]);
    expect(effectivePrefs(site).type).toEqual([]);
    // the same taste on a website: now it isn't about harnesses
    const g = observe({ says: "Menus are glass", topic: "material.glass" }, site);
    expect(g.promoted.map((p) => p.scope)).toEqual(["global"]);
    // and taste two types hold separately is global too
    observe({ says: "Nothing snaps", scope: "type", topic: "motion.no-snap" }, a);
    const t = observe({ says: "Nothing snaps", scope: "type", topic: "motion.no-snap" }, site);
    expect(t.promoted.map((p) => [p.scope, p.from])).toEqual([["global", ["every harness", "every website"]]]);
  });

  test("taste that moved up keeps up with what its projects say afterwards", () => {
    const [a, b, c] = [project("atlas", "app"), project("quill", "app"), project("ferry", "app")];
    observe({ says: "Rows are short", topic: "rows.short", quote: "shorter rows", at: "2026-09-01" }, a);
    observe({ says: "Rows are short", topic: "rows.short", quote: "tighter", at: "2026-09-02" }, b);
    const up = () => loadPrefs("type", a).find((p) => p.topic === "rows.short")!;
    expect(up().evidence).toHaveLength(2);
    expect(up().strength).toBe("strong");
    observe({ says: "Rows are short", topic: "rows.short", quote: "still too tall", at: "2026-09-03" }, a);
    observe({ says: "Rows are short", topic: "rows.short", quote: "way too tall", at: "2026-09-04" }, c);
    expect(up().evidence!.map((e) => e.quote)).toEqual(["shorter rows", "tighter", "still too tall", "way too tall"]);
    expect(up().from).toEqual(["atlas", "quill", "ferry"]);
    expect(up().strength).toBe("hard");
  });

  test("a long list of taste is set out by what it is about", () => {
    const root = project("atlas", "app");
    const say = (says: string, topic?: string) => observe({ says, topic, scope: "global" }, root);
    for (let i = 0; i < 5; i++) say(`motion ${i}`, `motion.m${i}`);
    for (let i = 0; i < 5; i++) say(`layout ${i}`, `layout.l${i}`);
    expect(compileBrief(root)).not.toContain("### motion");
    say("one about copy", "copy.terse"); say("no topic at all");
    const brief = compileBrief(root);
    expect(brief).toContain("### motion\n- motion 0");
    expect(brief).toContain("### layout\n- layout 0");
    // a single pref of its area and one with no topic come together at the end
    expect(brief).toMatch(/### and\n- one about copy\n- no topic at all/);
  });

  test("where taste holds is read from what the user said, not from how it was written down", () => {
    const a = project("atlas", "app");
    // the wording says "everywhere", their words don't: it is this project's
    expect(observe({ says: "The accent shows everywhere a thing is chosen", quote: "use the blue for the selected row too" }, a).pref.scope).toBe("project");
    expect(observe({ says: "Corners are round", quote: "round corners, in every project from now on" }, a).pref.scope).toBe("global");
    // no quote kept: the wording is all there is
    expect(observe({ says: "No drop shadows, in general" }, a).pref.scope).toBe("global");
  });

  test("edit puts a kept pref right and keeps its evidence; a reworded one still counts the old wording", () => {
    const [a, b, c] = [project("atlas", "app"), project("quill", "app"), project("ferry", "app")];
    const p = observe({ says: "Atlas's rows are 28px", quote: "shorter rows", why: "carried over" }, a).pref;
    const e = editPref(p.id, { says: "Rows are short", topic: "rows.short", why: "", see: ["atlas:src/Row.tsx"] }, a).pref;
    expect(e).toMatchObject({ id: p.id, says: "Rows are short", topic: "rows.short", was: ["Atlas's rows are 28px"], see: ["atlas:src/Row.tsx"] });
    expect(e.why).toBeUndefined();
    expect(e.evidence).toEqual(p.evidence);
    // said the old way again: the same pref, not a second one
    expect(observe({ says: "Atlas's rows are 28px", quote: "still too tall" }, a).pref.id).toBe(p.id);
    expect(loadPrefs("project", a)).toHaveLength(1);
    // a topic another project uses moves it up, as recording it would have
    const q = observe({ says: "Short rows please", quote: "tighter" }, b).pref;
    expect(loadPrefs("type", a)).toEqual([]);
    const up = editPref(q.id, { topic: "rows.short" }, b).promoted;
    expect(up.map((x) => [x.scope, x.type, x.from])).toEqual([["type", "app", ["atlas", "quill"]]]);
    // taste that moved up, reworded to hold for the type: no second copy is made when its projects speak again
    editPref(up[0]!.id, { says: "Rows are short: lists read as lists, not cards" }, a);
    observe({ says: "Short rows", topic: "rows.short", quote: "way too tall" }, c);
    const kept = loadPrefs("type", a);
    expect(kept.map((x) => x.says)).toEqual(["Rows are short: lists read as lists, not cards"]);
    expect(kept[0]!.from).toEqual(["atlas", "quill", "ferry"]);
    expect(() => editPref(p.id, { says: " " }, a)).toThrow(/forget/);
    expect(() => editPref("p-nope", { says: "x" }, a)).toThrow(/no pref p-nope/);
  });

  test("forget takes a mistake away and brings back what it had replaced", () => {
    const [a, b] = [project("atlas", "app"), project("quill", "app")];
    const old = observe({ says: "Text is 13px", topic: "type.body" }, a).pref;
    const wrong = observe({ says: "Text is 11px", topic: "type.body", replaces: old.id }, a).pref;
    expect(effectivePrefs(a).project.map((p) => p.says)).toEqual(["Text is 11px"]);
    const r = forgetPref(wrong.id, a);
    expect(r.restored.map((p) => p.id)).toEqual([old.id]);
    expect(effectivePrefs(a).project.map((p) => p.says)).toEqual(["Text is 13px"]);
    expect(loadPrefs("project", a)).toHaveLength(1);
    // taste that moved up from projects that still hold it would only move up again
    observe({ says: "Text is 13px", topic: "type.body" }, b);
    const up = loadPrefs("type", a)[0]!;
    expect(() => forgetPref(up.id, a)).toThrow(/atlas, quill still hold .* demote/);
    forgetPref(loadPrefs("project", b)[0]!.id, b);
    expect(forgetPref(up.id, a).pref.id).toBe(up.id);
    expect(loadPrefs("type", a)).toEqual([]);
    // a rejection, too
    const rej = addRejection({ tried: "a sparkle icon", scope: "global" }, a);
    expect(forgetRejection(rej.id, a)?.tried).toBe("a sparkle icon");
    expect(loadRejections("global")).toEqual([]);
    expect(forgetRejection("r-nope", a)).toBeNull();
  });

  test("evidence keeps the day it was said and where it is done right", () => {
    const a = project("quill");
    const p = observe({ says: "Sidebars float", quote: "make the sidebar float", at: "2026-10-02", see: ["quill:src/Sidebar.tsx"] }, a).pref;
    expect(p.evidence![0]).toMatchObject({ at: "2026-10-02", quote: "make the sidebar float" });
    expect(compileBrief(a)).toContain("- Sidebars float; see quill:src/Sidebar.tsx");
  });
});

describe("projects by name", () => {
  test("taste for a project gusteau isn't set up in is kept in its home, and moves in on init", () => {
    const at = projectByName("Iris", "/somewhere/iris");
    expect(at).toBe(profileRoot("iris"));
    observe({ says: "Flat and tonal, no borders", topic: "surface.flat", at: "2026-09-01" }, at);
    expect(findProject("iris")).toMatchObject({ name: "Iris", root: at });
    expect(listProjects().find((p) => p.name === "Iris")).toMatchObject({ prefs: 1, setUp: false, root: "/somewhere/iris" });
    // set up for real: the kept taste is the project's own now, and the profile is gone
    const root = join(tmp(), "iris");
    mkdirSync(root);
    expect(initProject(root, "a reader", { name: "Iris" }).adopted).toBe(1);
    expect(loadPrefs("project", root).map((p) => p.says)).toEqual(["Flat and tonal, no borders"]);
    expect(existsSync(at)).toBe(false);
    expect(findProject("iris")!.root).toBe(root);
  });

  test("a folder that became a platform of a product is that product, never a second project agreeing with it", () => {
    const atlas = project("atlas", "app");
    // the desktop app was set up on its own first, and said something
    const desktop = join(atlas, "apps", "desktop");
    mkdirSync(desktop, { recursive: true });
    initProject(desktop, "the desktop app", { name: "atlas-desktop" });
    observe({ says: "Panels float", topic: "layout.panels", at: "2026-09-01" }, desktop);
    expect(knownProjects().map((k) => k.name).sort()).toEqual(["atlas", "atlas-desktop"]);
    // then it became the product's desktop platform
    addPlatform(atlas, "desktop", { dir: "apps/desktop" });
    expect(knownProjects().map((k) => k.name)).toEqual(["atlas"]);
    expect(loadPrefs("platform", desktop).map((p) => p.scope)).toEqual(["platform"]);
    observe({ says: "Panels float", topic: "layout.panels", at: "2026-09-02" }, desktop);
    // one product saying it twice is not two projects agreeing
    expect(loadPrefs("global")).toEqual([]);
    expect(loadPrefs("type", atlas)).toEqual([]);
    expect(pruneProjects().map((p) => p.name)).toEqual(["atlas-desktop"]);
  });

  test("the folder gusteau's own home sits in is not a project", () => {
    const user = tmp();
    process.env.GUSTEAU_HOME = join(user, ".gusteau");
    register(user);
    observe({ says: "Quiet", topic: "look.quiet", scope: "global" }, user);
    expect(knownProjects()).toEqual([]);
  });

  test("like: another project's whole taste by name, kept in the brief when asked", () => {
    const cav = project("atlas");
    observe({ says: "Orange on black", topic: "color.orange", strength: "hard" }, cav);
    addRejection({ tried: "a blue accent", instead: "orange", scope: "project", source: "manual" }, cav);
    const text = tasteOf("atlas")!;
    expect(text).toContain("# The taste of atlas");
    expect(text).toContain("- Orange on black [hard]");
    expect(text).toContain("- a blue accent. Went with: orange");
    expect(text).toContain(`- its code: ${cav}`);
    expect(tasteOf("atlas", ["tokens"])).not.toContain("Orange on black");
    expect(tasteOf("nobody")).toBeNull();
    const here = project("other");
    expect(compileBrief(here)).not.toContain("Orange on black");
    expect(compileBrief(here, { like: ["atlas"] })).toContain("## Drawn from atlas");
    expect(keepLike("atlas", here)).toEqual(["atlas"]);
    expect(compileBrief(here)).toContain("- Orange on black [hard]");
    expect(() => keepLike("nobody", here)).toThrow(/no project/);
    expect(keepLike("atlas", here, true)).toEqual([]);
    expect(loadProject(here).like).toBeUndefined();
  });

  test("init --like starts from that project's colors, fonts, corners and motion", () => {
    const cav = project("atlas");
    const t = loadTokens(cav)!;
    const root = join(tmp(), "next");
    mkdirSync(root);
    const r = initProject(root, "a bright playful kids game", { like: "atlas" });
    expect(r.tokens.color).toEqual(t.color);
    expect(r.tokens.font).toEqual(t.font);
    expect(loadProject(root).like).toEqual(["atlas"]);
  });
});

describe("mine: the user's prompts from every agent's transcripts", () => {
  test("cleaning takes off what a harness wraps around a prompt", () => {
    expect(cleanPrompt(`<system-reminder>be good</system-reminder>\n<ruri:context>12k</ruri:context>\nmake the sidebar float\n↻ ruri started again`)).toBe("make the sidebar float");
    expect(cleanPrompt(`<command-name>/gusteau</command-name><command-message>gusteau</command-message>`)).toBe("/gusteau");
    expect(cleanPrompt(`<ruri:message from="x">hello</ruri:message>`)).toBe("");
  });

  test("an agent's own notes to itself aren't the user's words", () => {
    // a note an agent left for its next session, and the harness's order to carry on from it
    expect(cleanPrompt(`<handoff-note>\nWHO: Sam asked for a glass sidebar.\n</handoff-note>\n\nCarry on from where it leaves off, now — nobody else will tell you to.`)).toBe("");
    // a block that quotes other blocks goes whole; what the user typed after it stays
    expect(cleanPrompt(`<while-you-were-away>\nexchange 3: <system-reminder>x</system-reminder> the fonts changed\n</while-you-were-away>\nmake the corners rounder`)).toBe("make the corners rounder");
    expect(cleanPrompt(`<relevant>\nearlier: <handoff-note>glass everywhere</handoff-note>\n</relevant>\nnah, no glass`)).toBe("nah, no glass");
    expect(cleanPrompt(`↩ Back to what you were doing: the sidebar\nthe sidebar is too wide`)).toBe("the sidebar is too wide");
    // HTML the user pasted is theirs
    expect(cleanPrompt(`<div class="card">hi</div> make this card flat`)).toBe(`<div class="card">hi</div> make this card flat`);
  });

  test("a prompt written by another agent is marked, not taken for the user's", () => {
    expect(relayed("(otto, for Sam) New work: make the settings page glass")).toBe(true);
    expect(relayed("New round from Sam: he wants the sidebar floating", ["Sam"])).toBe(true);
    expect(relayed("put it in /Users/Sam/code and sign as Sam.dev", ["Sam"])).toBe(false);
    expect(relayed("make the sidebar float")).toBe(false);
    // set out like a report: a table, bold labels
    expect(relayed("Done.\n\n| Platform | Items |\n|---|---|\n| web | 60 |")).toBe(true);
    expect(relayed("**What shows** x\n**What changed** y\n**Not checked** z")).toBe(true);
  });

  test("what is about look and feel", () => {
    expect(designScore("the padding is way too big, tighten it")).toBe(2);
    expect(designScore("make the title sit on the left of the header row")).toBe(1);
    expect(designScore("fix the failing migration and push")).toBe(0);
  });

  function home() {
    const h = tmp();
    const line = (o: object) => JSON.stringify(o);
    const user = (text: string | object[], extra: object = {}) => line({ type: "user", message: { role: "user", content: text }, timestamp: "2026-11-02T10:00:00Z", cwd: "/work/github.com/me/atlas/web", sessionId: "s1", ...extra });
    put(h, {
      ".claude/projects/-work-atlas/s1.jsonl": [
        user("<system-reminder>x</system-reminder>the buttons are ugly, make them ghost buttons"),
        user([{ type: "tool_result", content: "…" }]),
        user("nah smaller"),
        user("now fix the login bug in the api", { timestamp: "2026-11-02T11:00:00Z" }),
        user("sidechain talk about fonts", { isSidechain: true }),
        user("the buttons are ugly, make them ghost buttons"),
        user("Hi, this is the nova chat, asking about fonts"),
      ].join("\n"),
      ".claude-work/projects/-work-atlas/s2.jsonl": user("round the corners more, 12px", { sessionId: "s2", timestamp: "2026-12-01T09:00:00Z" }),
      ".codex/sessions/2026/12/02/r.jsonl": [line({ type: "session_meta", payload: { cwd: "/work/github.com/me/quill" } }), line({ timestamp: "2026-12-02T09:00:00Z", type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: "dark mode should be the default theme" }] } } })].join("\n"),
      [`.grok/sessions/${encodeURIComponent("/work/github.com/me/quill")}/prompt_history.jsonl`]: line({ timestamp: "2026-12-03T09:00:00Z", session_id: "g1", prompt: "the sidebar font is too thin", is_bash: false }),
      ".config/ruri/projects.json": JSON.stringify({ projects: [{ path: "/work/github.com/me/atlas", sessions: [{ id: "chat1" }] }] }),
      ".config/ruri/turns/chat1/001.md": "# Exchange 1 — 2026-10-01T08:00:00Z\n\n## User\n\nuse a serif for headings\n\n## Tools\n\n- Bash\n\n## Assistant\n\nDone.\n",
    });
    return h;
  }

  test("every source, once each, named for its project, with the replies around a design prompt", () => {
    const m = collect({ home: home() });
    expect(m.read).toBe(7);
    expect(m.prompts.map((p) => [p.source, p.project, p.text, p.near ?? false])).toEqual([
      ["ruri", "atlas", "use a serif for headings", false],
      ["claude", "atlas", "the buttons are ugly, make them ghost buttons", false],
      ["claude", "atlas", "nah smaller", false],
      ["claude", "atlas", "now fix the login bug in the api", true],
      ["claude", "atlas", "round the corners more, 12px", false],
      ["codex", "quill", "dark mode should be the default theme", false],
      ["grok", "quill", "the sidebar font is too thin", false],
    ]);
    expect(collect({ home: home(), all: true }).prompts).toHaveLength(7);
    expect(collect({ home: home(), all: true }).prompts.every((p) => !p.near)).toBe(true);
    expect(collect({ home: home(), since: "2026-12-01" }).prompts.map((p) => p.project)).toEqual(["atlas", "quill", "quill"]);
    expect(collect({ home: home(), projects: ["quill"] }).prompts).toHaveLength(2);
    expect(projectOf("/gone/code/github.com/me/atlas/apps/web")).toBe("atlas");
  });

  test("writes a file per project, an index and the prompts as JSONL", () => {
    const out = join(tmp(), "mine");
    const r = mine({ home: home(), out });
    expect(r.files.map((f) => [f.project, f.prompts])).toEqual([["atlas", 5], ["quill", 2]]);
    const atlas = readFileSync(join(out, "atlas.md"), "utf8");
    expect(atlas).toContain("## 2026-11-02 · claude · s1 · /work/github.com/me/atlas/web");
    expect(atlas).toContain("[4] (near) now fix the login bug in the api");
    expect(readFileSync(join(out, "index.md"), "utf8")).toContain("- [ ] atlas: 5 prompts");
    expect(readFileSync(join(out, "prompts.jsonl"), "utf8").trim().split("\n")).toHaveLength(7);
    expect(JSON.parse(readFileSync(join(out, "state.json"), "utf8")).through).toBe("2026-12-03");
  });

  test("a later run takes away the files of projects with nothing left to read", () => {
    const out = join(tmp(), "mine");
    mine({ home: home(), out });
    expect(existsSync(join(out, "quill.md"))).toBe(true);
    mine({ home: home(), out, projects: ["atlas"] });
    expect(existsSync(join(out, "quill.md"))).toBe(false);
    expect(existsSync(join(out, "atlas.md"))).toBe(true);
  });

  test("the user's name, given once, marks what speaks of them and is remembered", () => {
    const h = home();
    put(h, { ".claude/projects/-work-atlas/s3.jsonl": JSON.stringify({ type: "user", message: { role: "user", content: "From Sam: the header font should be bolder" }, timestamp: "2026-12-04T10:00:00Z", cwd: "/work/github.com/me/atlas", sessionId: "s3" }) });
    const out = join(tmp(), "mine");
    mine({ home: h, out, me: ["Sam"] });
    expect(readFileSync(join(out, "atlas.md"), "utf8")).toContain("(relayed) From Sam: the header font should be bolder");
    expect(mine({ home: h, out }).prompts.filter((p) => p.relayed)).toHaveLength(1);
  });
});
