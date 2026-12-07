import { beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileBrief } from "../src/core/brief";
import { check } from "../src/core/check";
import { initProject } from "../src/core/init";
import { hasMyc, mycSheet, type MycSheet } from "../src/core/myc";
import { loadPrefs, observe } from "../src/core/prefs";
import { loadProject } from "../src/core/project";
import { formatInbox, inbox, reply, type Review } from "../src/core/review";
import { initSheet } from "../src/core/sheet";

const tmp = () => mkdtempSync(join(tmpdir(), "gusteau-"));

/** A stand-in for `myc`: `myc sheet --json` prints the sheet it is given. */
function fakeMyc(sheet: MycSheet | "broken") {
  const dir = tmp(), bin = join(dir, "myc");
  writeFileSync(join(dir, "sheet.json"), sheet === "broken" ? "" : JSON.stringify(sheet));
  writeFileSync(bin, sheet === "broken" ? "#!/bin/sh\necho 'no project here' >&2\nexit 1\n" : `#!/bin/sh\n[ "$1 $2" = "sheet --json" ] && cat "${join(dir, "sheet.json")}"\n`);
  chmodSync(bin, 0o755);
  process.env.GUSTEAU_MYC = bin;
}
/** A project mycelium keeps. */
function project() {
  const root = tmp();
  initProject(root, "a calm notes app called Quill");
  mkdirSync(join(root, ".mycelium"));
  return root;
}
const SHEET: MycSheet = {
  name: "Quill",
  items: [
    { slug: "ghost-button", name: "Ghost button", level: "atom", verdict: "approve", approved: { snapshot: "s1", at: "2026-12-04T10:00:00Z" } },
    { slug: "note-row", name: "Note row", level: "molecule", verdict: "approve", approved: { snapshot: "s2", at: "2026-12-04T10:00:00Z" }, changed: { own: ["src/NoteRow.tsx"], other: ["src/style.css"], before: "/c/note-row?at=s2" } },
    { slug: "toast", name: "Toast", level: null },
  ],
  inbox: [{ file: "src/Sidebar.tsx", symbol: "Sidebar", kind: "component", suggested: "sidebar" }],
};

beforeEach(() => {
  process.env.GUSTEAU_HOME = tmp();
  delete process.env.GUSTEAU_MYC;
});

describe("with mycelium", () => {
  test("without myc, or without a .mycelium/, gusteau works as before", async () => {
    const root = tmp();
    initProject(root, "a notes app");
    process.env.GUSTEAU_MYC = join(tmp(), "nothing-here");
    expect(hasMyc(root)).toBe(false);
    expect(inbox(root).changed).toEqual([]);
    expect((await check({ root })).passed).toBe(true);
    expect(existsSync(initSheet(root, { stack: "html" }).sheet)).toBe(true);
  });

  test("a myc that fails is no sheet, not an error", () => {
    const root = project();
    fakeMyc("broken");
    expect(mycSheet(root)).toBeNull();
    expect(inbox(root).changed).toEqual([]);
  });

  test("check reads what's missing from the code, not from mycelium's registry", async () => {
    const root = project();
    fakeMyc(SHEET);
    // mycelium's inbox names a Sidebar the code doesn't have: check goes by the code
    expect((await check({ root })).failures).toEqual([]);
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "Sidebar.tsx"), "export function Sidebar() { return <nav />; }\n");
    expect((await check({ root })).failures.map((f) => f.rule)).toEqual(["sheet.none"]);
  });

  test("review lists what changed since the user approved it, with its files", () => {
    const root = project();
    fakeMyc(SHEET);
    const b = inbox(root);
    expect(b.changed).toEqual([{ slug: "note-row", name: "Note row", own: ["src/NoteRow.tsx"], other: ["src/style.css"], before: "/c/note-row?at=s2" }]);
    expect(formatInbox(b)).toContain('## changed since you approved\n- note-row "Note row": src/NoteRow.tsx, src/style.css (shared)');
  });

  test("the brief has what changed since the user approved it, and mycelium's search", () => {
    const root = project();
    fakeMyc(SHEET);
    const brief = compileBrief(root);
    expect(brief).toContain("- Changed since the user approved them: Note row.");
    expect(brief).toContain("`myc search <words>`");
    expect(brief).not.toContain("myc play");
  });

  test("with mycelium, sheet init still writes the app's own sheet, and takes out 0.4's myc play note", () => {
    const root = project();
    fakeMyc(SHEET);
    const { saveProject } = require("../src/core/project");
    saveProject({ sheetBy: "mycelium" }, root);
    const s = initSheet(root, { stack: "react-bun" });
    expect(s.sheet).toBe(join(root, "design", "Design.tsx"));
    expect(existsSync(s.sheet)).toBe(true);
    expect(existsSync(join(root, "design", "review.json"))).toBe(true);
    expect(loadProject(root)).toMatchObject({ sheet: "design/Design.tsx", review: "design/review.json" });
    expect(loadProject(root).sheetBy).toBeUndefined();
  });

  test("Keep new is an approval: it confirms the prefs the change was made for", () => {
    const root = project();
    fakeMyc(SHEET);
    const file = join(root, "design", "review.json");
    mkdirSync(join(root, "design"), { recursive: true });
    writeFileSync(file, JSON.stringify({ items: { "note-row": { verdict: "change", thread: [{ author: "you", text: "rows feel cramped", at: "2026-12-04T09:00:00Z" }] } } }));
    inbox(root);
    const roomy = observe({ says: "Rows breathe: room between title and line", item: "note-row", quote: "rows feel cramped", topic: "rows.room" }, root).pref;
    reply("note-row", "Opened the rows up.", root, [roomy.id]);
    // what myc play writes on Keep new: the verdict, the snapshot, and a note in the thread as the user
    const r = JSON.parse(readFileSync(file, "utf8")) as Review & { items: Record<string, { approved?: unknown }> };
    r.items["note-row"]!.verdict = "approve";
    r.items["note-row"]!.approved = { snapshot: "s3", at: "2026-12-04T11:00:00Z" };
    r.items["note-row"]!.thread.push({ author: "you", text: "Keep new", at: "2026-12-04T11:00:00Z" });
    writeFileSync(file, JSON.stringify(r));
    const b = inbox(root);
    expect(b.confirmed.map((p) => p.id)).toEqual([roomy.id]);
    expect(loadPrefs("project", root)[0]!.evidence?.at(-1)).toMatchObject({ item: "note-row", verdict: "approve" });
    // the snapshot rides along untouched
    expect(JSON.parse(readFileSync(file, "utf8")).items["note-row"].approved).toEqual({ snapshot: "s3", at: "2026-12-04T11:00:00Z" });
  });
});
