import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { lintBehaviour } from "../src/core/behave";
import { compileBrief } from "../src/core/brief";
import { check } from "../src/core/check";
import { flowFailures, flows, flowsIn, formatFlows, momentsIn } from "../src/core/flows";
import { initProject } from "../src/core/init";
import { tasteOf } from "../src/core/like";
import { designScore, mine, uxScore } from "../src/core/mine";
import { loadMoments, momentNamed, saveMoment } from "../src/core/moments";
import { looksElsewhere, editPref, editTopic, effectivePrefs, loadPrefs, observe, type Pref } from "../src/core/prefs";
import { findProject, loadProject, projectByName, tasteRoot } from "../src/core/project";
import { addPlatform } from "../src/core/platform";
import { inbox, reply } from "../src/core/review";
import { initSheet, sheetTemplate } from "../src/core/sheet";
import { taste } from "../src/core/taste";
import { saveType } from "../src/core/types";
import { formatMap, momentOf, sideOf, uxGaps, uxMap } from "../src/core/ux";

const tmp = () => mkdtempSync(join(tmpdir(), "gusteau-"));
const put = (root: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); }
};
function project(name: string, type?: string) {
  const root = join(tmp(), name);
  mkdirSync(root, { recursive: true });
  initProject(root, `a thing called ${name}`, { name, type });
  return root;
}
const mapOf = (root: string) => uxMap(Object.values(effectivePrefs(root)).flat());
const at = (root: string, moment: string) => mapOf(root).find((m) => m.moment.name === moment)!;

beforeEach(() => {
  process.env.GUSTEAU_HOME = tmp();
  process.env.GUSTEAU_MYC = join(tmp(), "no-myc");
});

describe("sides and moments", () => {
  const p = (x: Partial<Pref>) => sideOf({ topic: undefined, ...x });
  test("what is written down wins, then what it carries, then its moment, then its topic", () => {
    expect(p({ side: "work", topic: "loading.x" })).toEqual({ side: "work", known: true });
    expect(p({ serves: ["wait"], topic: "feedback.morph" })).toEqual({ side: "ui", known: true });
    expect(p({ moment: "fail", topic: "chat.retry" })).toEqual({ side: "ux", known: true });
    expect(p({ topic: "loading.skeleton" })).toEqual({ side: "ux", known: true });
    expect(p({ topic: "work.sketch" })).toEqual({ side: "work", known: true });
    expect(p({ topic: "material.glass" })).toEqual({ side: "ui", known: true });
    // nothing says: read as a look, and listed as unsorted
    expect(p({ topic: "chat.bubbles" })).toEqual({ side: "ui", known: false });
    expect(p({})).toEqual({ side: "ui", known: false });
  });

  test("a moment goes by its name or a word for it; the user adds their own", () => {
    expect(momentNamed("loading")?.name).toBe("wait");
    expect(momentNamed("Fail")?.name).toBe("fail");
    expect(momentOf({ topic: "errors.toast" })).toBe("fail");
    expect(momentOf({ topic: "chat.stick" })).toBe("always");
    expect(() => saveMoment({ name: "hand off" })).toThrow(/say what the moment/);
    saveMoment({ name: "hand off", is: "Giving it to someone else." });
    expect(loadMoments().at(-1)).toMatchObject({ name: "hand-off", is: "Giving it to someone else." });
    // a starter moment changed keeps the rest of what it says
    saveMoment({ name: "wait", is: "While the model thinks." });
    expect(momentNamed("wait")).toMatchObject({ is: "While the model thinks.", asks: expect.any(Array) });
    for (const m of loadMoments().slice(0, -1)) expect([m.name, m.asks!.length > 0, m.usual!.length > 0]).toEqual([m.name, true, true]);
  });
});

describe("the map: one behaviour, and the look that carries it", () => {
  test("a behaviour is everywhere; each type carries it its own way", () => {
    saveType({ name: "harness", is: "An agent harness." });
    const app = project("atlas", "app"), tui = project("ferry", "terminal");
    const say = observe({ says: "Saving says so without moving me", scope: "global", side: "ux", moment: "saving", topic: "respond.save" }, app).pref;
    expect(say).toMatchObject({ side: "ux", moment: "respond" });
    const morph = observe({ says: "The button turns into a check and back", scope: "type", serves: [say.id] }, app).pref;
    // an id is kept as the topic, which holds in every project
    expect(morph).toMatchObject({ side: "ui", serves: ["respond.save"] });
    observe({ says: "The status line says Saved", scope: "type", serves: ["respond.save"] }, tui);
    expect(at(app, "respond").rows.map((r) => [r.ux.says, r.ui.map((u) => u.says)])).toEqual([["Saving says so without moving me", ["The button turns into a check and back"]]]);
    expect(at(tui, "respond").rows[0]!.ui.map((u) => u.says)).toEqual(["The status line says Saved"]);
    // a look for the moment as a whole, and the narrower look first
    observe({ says: "This one flashes the row", serves: ["respond.save", "wait"] }, app);
    expect(at(app, "respond").rows[0]!.ui.map((u) => u.scope)).toEqual(["project", "type"]);
    expect(at(app, "wait")).toMatchObject({ rows: [], ui: [expect.objectContaining({ says: "This one flashes the row" })] });
    const gaps = uxGaps(mapOf(app));
    expect(gaps.unshown).toEqual([]);
    expect(gaps.moments.map((m) => m.name)).toContain("fail");
    expect(gaps.moments.map((m) => m.name)).not.toContain("wait");
    // a look for a behaviour nobody kept is said, not dropped
    const lost = observe({ says: "It folds away", serves: ["respond.gone"] }, app).pref;
    const held = Object.values(effectivePrefs(app)).flat();
    expect(uxGaps(uxMap(held), held).adrift.map((g) => [g.ui.id, g.to])).toEqual([[lost.id, "respond.gone"]]);
  });

  test("a behaviour with no look here shows how the user's other projects carry it", () => {
    const app = project("atlas", "app"), other = project("quill", "app"), tui = project("ferry", "terminal");
    const say = observe({ says: "Loading shows how far along it is", scope: "global", side: "ux", topic: "wait.progress" }, app).pref;
    const bar = observe({ says: "A line fills along the input's edge", serves: ["wait.progress"] }, other).pref;
    observe({ says: "A percentage in the status line", scope: "type", serves: ["wait.progress"] }, tui);
    const map = mapOf(app), elsewhere = looksElsewhere(map, app);
    expect(elsewhere[say.id]!.map((e) => [e.of, e.ui.says])).toEqual([["every terminal", "A percentage in the status line"], ["quill", "A line fills along the input's edge"]]);
    expect(formatMap(map, { elsewhere })).toContain(`→ none kept here; quill: A line fills along the input's edge  [${bar.id}]`);
    // where the look is kept, nothing is borrowed
    expect(looksElsewhere(mapOf(other), other)).toEqual({});
  });

  test("the brief says how it works first, by moment, each with its look, and the look isn't said twice", () => {
    const a = project("atlas", "app");
    observe({ says: "A misclick can be taken back", scope: "global", topic: "undo.misclick" }, a);
    observe({ says: "Undo sits in the toast", serves: ["undo.misclick"], topic: "toast.undo" }, a);
    observe({ says: "Ghost buttons", topic: "buttons.ghost" }, a);
    observe({ says: "Show it before you say it is done", topic: "work.look", scope: "global" }, a);
    const brief = compileBrief(a);
    expect(brief).toMatch(/## How it works\n### undo: .+\n- A misclick can be taken back\n  - shows as: Undo sits in the toast \(this project\)\n/);
    expect(brief.match(/Undo sits in the toast/g)).toHaveLength(1);
    expect(brief).toMatch(/Nothing settled for: always, start, .*`gusteau moments <name>`/);
    expect(brief).toContain("## This project\n- Ghost buttons");
    expect(brief).toContain("## Working with them\n- Show it before you say it is done");
    expect(brief.indexOf("## How it works")).toBeLessThan(brief.indexOf("## This project"));
  });

  test("behaviour moves up like any taste, keeping its side, its moment and what carries it", () => {
    const [a, b] = [project("atlas", "app"), project("quill", "app")];
    const both = (r: string) => {
      observe({ says: "It retries by itself", side: "ux", moment: "fail", topic: "chat.self-heal" }, r);
      return observe({ says: "A thin line says it is retrying", serves: ["chat.self-heal"], topic: "retry.line" }, r);
    };
    both(a);
    expect(both(b).promoted.map((p) => [p.scope, p.serves])).toEqual([["type", ["chat.self-heal"]]]);
    expect(loadPrefs("type", a).map((p) => [p.side, p.moment, p.serves])).toEqual([["ux", "fail", undefined], ["ui", undefined, ["chat.self-heal"]]]);
    expect(at(a, "fail").rows[0]!.ui).toHaveLength(1);
  });

  test("a behaviour and its look don't read as similar or as a contradiction", () => {
    const a = project("atlas", "app");
    observe({ says: "Copying a message confirms on the copy button", side: "ux", moment: "respond", topic: "respond.copy" }, a);
    const look = observe({ says: "Copying a message turns the copy button into a check", serves: ["respond.copy"] }, a);
    expect([look.similar, look.conflicts]).toEqual([[], []]);
  });

  test("what doesn't fit is said plainly", () => {
    const a = project("atlas", "app");
    const bare = observe({ says: "It answers at once", side: "ux" }, a).pref;
    expect(() => observe({ says: "A flash", serves: [bare.id] }, a)).toThrow(/has no topic.*--topic/);
    expect(() => observe({ says: "A flash", side: "ux", serves: ["wait"] }, a)).toThrow(/goes on the look/);
    expect(() => observe({ says: "A flash", side: "ui", moment: "wait" }, a)).toThrow(/how something works/);
    expect(() => observe({ says: "A flash", moment: "sideways" }, a)).toThrow(/no moment "sideways".*moments add/);
    expect(loadPrefs("project", a)).toHaveLength(1);
  });

  test("edit sorts one pref, or a topic everywhere it is kept", () => {
    const [a, b] = [project("atlas", "app"), project("quill", "website")];
    const p = observe({ says: "It stays at the newest message", topic: "chat.bottom" }, a).pref;
    expect(sideOf(p).known).toBe(false);
    editPref(p.id, { side: "ux", moment: "read" }, a);
    expect(loadPrefs("project", a)[0]).toMatchObject({ side: "ux", moment: "read" });
    // back to a look: its moment goes with the side it belonged to
    editPref(p.id, { serves: ["read"] }, a);
    expect(loadPrefs("project", a)[0]).toMatchObject({ side: "ui", serves: ["read"] });
    expect(loadPrefs("project", a)[0]!.moment).toBeUndefined();
    addPlatform(b, "web");
    observe({ says: "Chats follow the newest", topic: "chat.bottom", scope: "platform" }, join(b, "platforms/web"));
    observe({ says: "The list glides", serves: ["chat.bottom"] }, a);
    const r = editTopic("chat.bottom", { side: "ux", moment: "read", topic: "read.follow" }, a);
    // two projects of different types held it: it is global, sorted as they are
    expect(loadPrefs("global")).toMatchObject([{ topic: "read.follow", side: "ux", moment: "read" }]);
    expect(r.prefs.length).toBeGreaterThanOrEqual(2);
    expect(at(a, "read").rows[0]!.ui.map((u) => u.says)).toEqual(["The list glides"]);
    expect(() => editTopic("no.such", { side: "ux" }, a)).toThrow(/no pref on the topic/);
  });

  test("another project's taste, one side of it", () => {
    const a = project("atlas", "app");
    observe({ says: "Escape closes the top thing", topic: "keyboard.escape" }, a);
    observe({ says: "It sinks back", serves: ["keyboard.escape"] }, a);
    observe({ says: "Paper, not steel", topic: "color.paper" }, a);
    const ux = tasteOf("atlas", ["ux"])!, ui = tasteOf("atlas", ["ui"])!, all = tasteOf("atlas")!;
    expect(ux).toContain("## How it works\n- Escape closes the top thing (find)\n  - shows as: It sinks back");
    expect(ux).not.toContain("Paper, not steel");
    expect(ui).toContain("Paper, not steel");
    expect(ui).not.toContain("Escape closes");
    expect(all).toContain("Escape closes");
    expect(all).toContain("Paper, not steel");
    expect(all.match(/It sinks back/g)).toHaveLength(1);
    // a look for something wanted everywhere is shown with it, though the project never said it itself
    observe({ says: "Nothing is ever lost", topic: "undo.nothing-lost", scope: "global" }, a);
    observe({ says: "Bold wins everywhere", topic: "undo.unrelated", scope: "global" }, a);
    observe({ says: "A row slides back in", serves: ["undo.nothing-lost"] }, a);
    const wide = tasteOf("atlas", ["ux"])!;
    expect(wide).toContain("- Nothing is ever lost (undo)\n  - shows as: A row slides back in");
    expect(wide).not.toContain("Bold wins everywhere");
  });

  test("approving a flow confirms taste kept at any level", () => {
    const a = project("atlas", "app");
    const g = observe({ says: "Nothing is lost", side: "ux", moment: "undo", scope: "type" }, a).pref;
    put(a, { "design/review.json": JSON.stringify({ items: {} }) });
    reply("flow-draft", "The draft stays when the window closes", a, [g.id]);
    const f = join(a, "design/review.json"), r = JSON.parse(readFileSync(f, "utf8"));
    r.items["flow-draft"].verdict = "approve";
    writeFileSync(f, JSON.stringify(r));
    expect(inbox(a).confirmed.map((p) => p.id)).toEqual([g.id]);
    // what is said on a flow is about how it works
    expect(observe({ says: "Closing asks nothing", item: "flow-draft", quote: "just close" }, a).pref.side).toBe("ux");
  });
});

describe("flows: how it works, on the sheet", () => {
  const FORM = `import { useState } from "react";
export function RenameForm({ onSave }) { return <form onSubmit={onSave}><input placeholder="Name" /></form>; }
export function DeleteRow({ id }) { return <button onClick={() => deleteChat(id)}>Delete</button>; }
export function Chats() { const { data, isLoading } = useQuery("chats"); return <ul>{data.map((c) => <li>{c.name}</li>)}</ul>; }
export function Logo() { useEffect(() => { el.removeEventListener("x", f); }, []); return <svg />; }`;

  test("a piece's moments are read from its code, with what the code says nothing of", () => {
    expect(momentsIn(`<form onSubmit={save}>`)).toEqual({ moments: ["enter"], open: [] });
    expect(momentsIn(`<button onClick={() => removeChat(id)}>x</button>`)).toEqual({ moments: ["undo"], open: ["undo"] });
    expect(momentsIn(`removeChat(id); toast("Removed", { undo })`)).toEqual({ moments: ["undo"], open: [] });
    expect(momentsIn(`const q = useQuery("a"); q.data.map(x)`)).toEqual({ moments: ["wait"], open: ["fail", "empty"] });
    expect(momentsIn(`localStorage.removeItem("a"); el.removeEventListener("b", c); node.removeChild(d)`).moments).toEqual([]);
    expect(momentsIn(`Button("Delete", role: .destructive) { drop() }.confirmationDialog("Sure?")`)).toEqual({ moments: ["undo"], open: [] });
  });

  test("flows says what no flow walks through; check holds a sheet to it once it has one", async () => {
    const a = project("atlas", "app");
    put(a, { "package.json": `{"dependencies":{"react":"19","vite":"6"}}`, "src/chats.tsx": FORM });
    expect(flows(a).acts.map((x) => [x.name, x.moments, x.open])).toEqual([["RenameForm", ["enter"], []], ["DeleteRow", ["undo"], ["undo"]], ["Chats", ["wait"], ["fail", "empty"]]]);
    expect(compileBrief(a)).toContain("3 pieces do something here");
    initSheet(a);
    // a fresh sheet has the helpers and no flow of its own
    expect(flows(a).flows).toEqual([]);
    expect(flowFailures(flows(a))).toEqual([]);
    const f = join(a, "src/design/Design.tsx");
    writeFileSync(f, readFileSync(f, "utf8").replace("<Flows>", `<Flows>
      <Flow id="flow-rename" title="Renaming" note="In place." moments="enter respond">
        <Step does="Click the name" then="A field"><RenameForm /></Step>
        <Step does="Enter" then="Done"><RenameForm /></Step>
      </Flow>
      <Flow id="flow-stub" title="Nothing yet" note="…" moments="wait"><Step does="a" then="b" /></Flow>`) + "\n// gusteau-flow-skip: Chats — the list is on every page\n");
    const now = flows(a);
    expect(now.flows.map((x) => [x.id, x.steps, x.moments])).toEqual([["flow-rename", 2, ["enter", "respond"]], ["flow-stub", 1, ["wait"]]]);
    expect(now.missing.map((x) => x.name)).toEqual(["DeleteRow"]);
    expect(now.acts.find((x) => x.name === "Chats")!.skipped).toBe("the list is on every page");
    const failing = (await check({ root: a })).failures.map((x) => x.rule);
    expect(failing).toContain("flow.missing");
    expect(failing).toContain("flow.steps");
    expect(formatFlows(now, "atlas")).toMatch(/No flow walks through \(1\):\n  DeleteRow/);
  });

  test("a sheet from before flows gets the helpers beside it, and is told how to take them in", () => {
    const a = project("atlas", "app");
    put(a, { "package.json": `{"dependencies":{"react":"19","vite":"6"}}`, "src/design/Design.tsx": "export function Item() {}" });
    const r = initSheet(a);
    expect(r.kept.some((f) => f.endsWith("Design.tsx"))).toBe(true);
    expect(r.wrote.some((f) => f.endsWith("flows.tsx"))).toBe(true);
    expect(existsSync(join(a, "src/design/flows.css"))).toBe(true);
    expect(r.next.join("\n")).toContain(`import { Flows, Flow, Step } from "./flows"`);
    expect(initSheet(project("quill"), { stack: "react-bun" }).next.join("\n")).not.toContain("has no flows yet");
  });

  test("flows in an HTML sheet and a SwiftUI one", () => {
    expect(flowsIn(`<section class="d-item" data-item="flow-a" data-flow="enter fail" data-note="n"><ol><li data-does="x" data-then="y">A</li><li data-does="z">B</li></ol></section><section data-item="atom" data-note="n"></section>`, "sheet.html"))
      .toMatchObject([{ id: "flow-a", steps: 2, moments: ["enter", "fail"], note: true }]);
    expect(flowsIn(`SheetFlow(id: "flows/a", name: "A", note: "n", moments: "wait") {\n SheetStep("x", then: "y") { Row() }\n SheetStep("z", then: "w") { Row() }\n}\nSheetItem(id: "atoms/b", name: "B", note: "n") { Other() }`, "S.swift"))
      .toMatchObject([{ id: "flows/a", steps: 2, moments: ["wait"], text: expect.not.stringContaining("Other") }]);
    for (const s of ["html", "swiftui", "vite"] as const) expect(sheetTemplate(s)).toMatch(/Flow/);
  });
});

describe("behaviour in code and on the page", () => {
  test("the browser's own dialogs, and what only a mouse can use", () => {
    const root = tmp();
    put(root, {
      "a.tsx": `if (confirm("Sure?")) go();
<div className="row" onClick={open}>x</div>
<div role="button" tabIndex={0} onClick={open}>x</div>
<div className="menu-backdrop" onClick={close} />
<span onClick={(e) => e.stopPropagation()}>x</span>
<button onClick={open}>x</button>
// alert("a comment")
<li onClick={open}>x</li> {/* gusteau-ignore */}`,
      "own.tsx": `import { confirm } from "./dialog";\nif (await confirm("Sure?")) go();`,
      "store.ts": `class S {\n  prompt(chat: string) { return chat; }\n  go() { this.prompt("a"); window.alert("x"); }\n}`,
    });
    expect(lintBehaviour(root).map((f) => [f.where, f.rule]).sort()).toEqual([["a.tsx:1", "ux.native-dialog"], ["a.tsx:2", "ux.keyboard"], ["store.ts:3", "ux.native-dialog"]]);
  });

  test("the rendered page: hover, keyboard, names, wrapping, width, held to the user's words", async () => {
    const a = project("atlas", "app");
    observe({ says: "Everything clickable responds", topic: "respond.every" }, a);
    observe({ says: "A label never wraps onto a second line", topic: "text.one-line" }, a);
    const page = (body: string) => { const f = join(tmp(), "p.html"); writeFileSync(f, `<!doctype html><style>body{font:16px sans-serif;margin:24px} button{background:#eee;border:0;padding:8px} .ok:hover{background:#bbb}</style>${body}`); return f; };
    let bad;
    try { bad = await taste(page(`<button>Dead</button> <button class="ok">Alive</button> <button style="width:60px">Two whole words</button> <div style="cursor:pointer">Open me</div><input name="q"><div style="width:2000px;height:4px;background:#000"></div>`), { root: a }); }
    catch (e) { if (/browser/.test((e as Error).message)) return; throw e; }
    const b = bad.metrics.behaves;
    expect(b.still).toEqual(["Dead", "Two whole words"]);
    expect(b).toMatchObject({ hovered: 3, unreachable: ["Open me"], nameless: ["q"], wrapped: ["Two whole words"] });
    expect(b.sideways).toBeGreaterThan(500);
    const from = bad.findings.map((f) => f.from.split(" ")[0]);
    for (const id of ["ux.keyboard", "ux.enter", "ux.sideways"]) expect(from).toContain(id);
    expect(bad.findings.find((f) => /pointer/.test(f.message))!.from).toContain("Everything clickable responds");
    const good = await taste(page(`<button class="ok">Alive</button> <a href="#">A link</a> <input aria-label="Search" placeholder="Search">`), { root: a });
    expect(good.findings.filter((f) => /ux\.|clickable|label/.test(f.from))).toEqual([]);
  }, 30_000);
});

describe("mining for how things work", () => {
  test("a prompt is about how it looks, how it works, both or neither", () => {
    expect(uxScore("i shouldn't have to press save every time, it should just save by itself")).toBe(2);
    expect(designScore("i shouldn't have to press save every time, it should just save by itself")).toBe(0);
    expect(uxScore("bump the version in the lockfile")).toBe(0);
  });

  test("ux is gathered with the rest, or on its own, apart from an earlier read", () => {
    const home = tmp(), session = join(home, ".claude", "projects", "x", "s.jsonl");
    const line = (text: string, i: number) => JSON.stringify({ type: "user", cwd: "/gone/github.com/sam/atlas", sessionId: "s", timestamp: `2026-10-0${i}T10:00:00Z`, message: { content: text } });
    put(home, { ".claude/projects/x/s.jsonl": [line("make the sidebar darker and the font smaller", 1), line("x".repeat(500), 2), line("it should just retry by itself when the wifi drops, i shouldn't have to click anything", 3), line("y".repeat(500), 4)].join("\n") });
    expect(existsSync(session)).toBe(true);
    const all = mine({ home });
    expect(all.prompts.map((p) => p.about)).toEqual([["ui"], ["ux"]]);
    const ux = mine({ home, about: "ux" });
    expect(ux.prompts).toHaveLength(1);
    expect(ux.dir).toBe(join(all.dir, "ux"));
    expect(readFileSync(ux.files[0]!.file, "utf8")).toContain("(ux) it should just retry");
    // the first read's files are still there, ticks and all
    expect(existsSync(all.files[0]!.file)).toBe(true);
  });

  test("agents and scripts are told from the user: a name given once, whose message it is, an opening sent over and over", () => {
    const home = tmp();
    const say = (text: string, i: number) => JSON.stringify({ type: "user", cwd: "/gone/github.com/sam/atlas", sessionId: "s" + i, timestamp: `2026-10-01T10:00:${String(i).padStart(2, "0")}Z`, message: { content: text } });
    const job = "Make exactly one picture with your drawing tool. Use the text below exactly as it is written, and attach the picture I give you, then save it. ".padEnd(210, "x");
    put(home, { ".claude/projects/x/s.jsonl": [
      say("the sidebar should be darker, says Sam", 1), say("From otto (PM): the button should undo when pressed", 2), say("from the sidebar you should be able to undo when you click", 3),
      ...[4, 5, 6, 7].map((i) => say(`${job} button ${i}`, i)),
    ].join("\n") });
    mine({ home, me: ["Sam"] });
    const by = (about?: "ux") => Object.fromEntries(mine({ home, about }).prompts.map((p) => [p.text.slice(0, 12), !!p.relayed]));
    expect(by()).toEqual({ "the sidebar ": true, "From otto (P": true, "from the sid": false, "Make exactly": true });
    // the ux read has a folder of its own, and still knows the name
    expect(by("ux")).toMatchObject({ "From otto (P": true });
    expect(JSON.parse(readFileSync(join(process.env.GUSTEAU_HOME!, "mine/ux/state.json"), "utf8")).me).toEqual(["Sam"]);
  });
});

describe("one project's taste is in one place", () => {
  test("from inside a folder gusteau isn't set up in, its taste is the profile's; a folder of its own takes the profile in", () => {
    const code = join(tmp(), "atlas"); mkdirSync(code);
    const profile = projectByName("atlas", code);
    writeFileSync(join(profile, ".gusteau/project.yaml"), `name: atlas\nhome: ${code}\ntype: app\n`);
    observe({ says: "Undo is always there", topic: "undo.always" }, profile);
    expect(tasteRoot(code)).toBe(profile);
    expect(compileBrief(tasteRoot(code))).toContain("Undo is always there");
    expect(existsSync(join(code, ".gusteau"))).toBe(false);
    expect(tasteRoot(join(code, ".."))).toBe(join(code, ".."));
    // an agent recorded something in the folder itself, as it used to go
    observe({ says: "It stays where I left it", topic: "return.place" }, code);
    expect(tasteRoot(code)).toBe(code);
    expect(loadPrefs("project", code).map((p) => p.says).sort()).toEqual(["It stays where I left it", "Undo is always there"]);
    expect(loadProject(code).type).toBe("app");
    expect(existsSync(profile)).toBe(false);
    expect(findProject("atlas")!.root).toBe(code);
  });

  test("init takes in a profile without losing what the folder already had", () => {
    const code = join(tmp(), "quill"); mkdirSync(code);
    observe({ says: "Kept by name", topic: "a.b" }, projectByName("quill"));
    observe({ says: "Kept in the folder", topic: "c.d" }, code);
    initProject(code, "a reader", { name: "quill" });
    expect(loadPrefs("project", code).map((p) => p.says).sort()).toEqual(["Kept by name", "Kept in the folder"]);
  });
});
