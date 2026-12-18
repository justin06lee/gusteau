import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { audit, auditFailures, exportsOf, formatAudit, sheetItems, skipsIn } from "../src/core/audit";
import { check } from "../src/core/check";
import { compileBrief } from "../src/core/brief";
import { initProject } from "../src/core/init";
import { loadProject, saveProject } from "../src/core/project";
import { detectStack, frameCss, initSheet } from "../src/core/sheet";
import { loadTokens } from "../src/core/tokens";

const tmp = () => mkdtempSync(join(tmpdir(), "gusteau-"));
const put = (root: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), text);
  }
};

beforeEach(() => {
  process.env.GUSTEAU_HOME = tmp();
  process.env.GUSTEAU_MYC = join(tmp(), "no-myc");
});

/** A small Next app: two components in one file, an icon library, a page with a dynamic route, a route group. */
function nextApp() {
  const root = tmp();
  initProject(root, "a booking app for a small climbing gym");
  put(root, {
    "package.json": JSON.stringify({ dependencies: { next: "16", react: "19" } }),
    "src/components/Button.tsx": `export function Button({ children }: { children: string }) { return <button className="btn">{children}</button>; }\nexport const IconButton = ({ label }: { label: string }) => <button aria-label={label} />;\nexport const SIZES = [1, 2];\n`,
    "src/components/Nav.tsx": `import { Menu, X } from "lucide-react";\nimport { Button } from "./Button";\nexport default function Nav() { return <nav><Menu /><X /><Button>Book</Button></nav>; }\n`,
    "src/components/Stage.tsx": `export function Stage() { return <div />; }\n`,
    "src/components/Telemetry.tsx": `export function Telemetry() { return null; }\n`,
    "src/icons/index.tsx": `export const Rope = () => <svg />;\nexport const Chalk = () => <svg />;\n`,
    "src/app/layout.tsx": `export default function RootLayout({ children }: { children: React.ReactNode }) { return <html><body>{children}</body></html>; }\n`,
    "src/app/page.tsx": `export default function Home() { return <main />; }\n`,
    "src/app/(shop)/pricing/page.tsx": `export default function Pricing() { return <main />; }\n`,
    "src/app/routes/[slug]/page.tsx": `export default function Route() { return <main />; }\n`,
    "src/app/api/thing/route.ts": `export async function GET() { return new Response("ok"); }\n`,
    "src/components/Button.test.tsx": `export function Fixture() { return <div />; }\n`,
  });
  return root;
}

describe("what the code is made of", () => {
  test("exported components, not constants", () => {
    expect(exportsOf(`export function Card() {}\nexport const Row = () => null;\nexport const MAX = 3;\nexport default function Page() {}\nexport const Memo = memo(() => null);\nexport const useThing = () => 1;\n`)).toEqual(["Card", "Page", "Row", "Memo"]);
  });

  test("components, pages from file routes, and icons from their library and the app's icon folder", () => {
    const a = audit(nextApp());
    const byKind = (k: string) => a.pieces.filter((p) => p.kind === k).map((p) => p.kind === "page" ? p.route : p.name).sort();
    expect(byKind("component")).toEqual(["Button", "IconButton", "Nav", "RootLayout", "Stage", "Telemetry"]);
    expect(byKind("page")).toEqual(["/", "/pricing", "/routes/[slug]"]);
    expect(byKind("icon")).toEqual(["Chalk", "Menu", "Rope", "X"]);
    expect(a.pieces.find((p) => p.name === "Menu")).toMatchObject({ from: "lucide-react", level: "atom" });
    expect(a.pieces.find((p) => p.name === "RootLayout")!.level).toBe("template");
    expect(a.pieces.find((p) => p.name === "Nav")!.level).toBe("organism");
    expect(a.sheet).toEqual([]);
  });

  test("SwiftUI: views by what they draw, and the SF Symbols they name", () => {
    const root = tmp();
    initProject(root, "an iPhone app");
    put(root, { "App/Views.swift": `import SwiftUI
struct Glyph: View { var body: some View { Image(systemName: "bolt.fill") } }
struct Row: View { var body: some View { HStack { Glyph(); Text("x") } } }
struct HomeView: View { var body: some View { List { Row(); Row() }.toolbar { Glyph() } } }
struct HomeView_Previews: PreviewProvider { static var previews: some View { HomeView() } }
` });
    const a = audit(root);
    expect(a.pieces.map((p) => [p.name, p.kind, p.level])).toEqual([["Glyph", "component", "atom"], ["Row", "component", "molecule"], ["HomeView", "component", "organism"], ["bolt.fill", "icon", "atom"]]);
  });

  test("a front end with no sheet fails check, once, saying how big it is", async () => {
    const root = nextApp();
    const r = await check({ root });
    const sheet = r.failures.filter((f) => f.rule.startsWith("sheet."));
    expect(sheet).toHaveLength(1);
    expect(sheet[0]).toMatchObject({ rule: "sheet.none", message: "a front end of 6 components, 3 pages, 4 icons with no design sheet" });
  });
});

describe("how much of it the sheet shows", () => {
  const SHEET = `"use client";
// gusteau-sheet-skip: Telemetry — it draws nothing
import { Button as Btn } from "../components/Button";
import Nav from "../components/Nav";
import * as Icons from "../icons";
import { Menu } from "lucide-react";
const Stage = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;
export function Design() {
  return <>
    <Item id="button" title="Button" note="The one control."><Btn>Book</Btn></Item>
    <Item id="nav" title="Nav" note={"The top bar"}><Stage><Nav /></Stage></Item>
    <Item id="icons" title="Icons"><Menu /></Item>
    <Item id="nav" title="Nav again" note="twice"><Nav /></Item>
    <Item id="page-home" title="Home" note="Live."><iframe src="/" /></Item>
    <Item id="page-route" title="A route" note="Live."><iframe src="/routes/kilter-board?x=1" /></Item>
  </>;
}
`;
  function withSheet() {
    const root = nextApp();
    put(root, { "src/design/Design.tsx": SHEET });
    saveProject({ sheet: "src/design/Design.tsx" }, root);
    return root;
  }

  test("imported (by its own name, under another, or a whole module), named, or skipped with why", () => {
    const a = audit(withSheet());
    const shown = a.pieces.filter((p) => p.shown).map((p) => p.route ?? p.name).sort();
    // Stage is the sheet's own helper, not the app's Stage; X is never named; /pricing isn't framed
    expect(shown).toEqual(["/", "/routes/[slug]", "Button", "Chalk", "Menu", "Nav", "Rope", "Telemetry"]);
    expect(a.pieces.find((p) => p.name === "Telemetry")!.skipped).toBe("it draws nothing");
    expect(a.missing.map((p) => p.route ?? p.name).sort()).toEqual(["/pricing", "IconButton", "RootLayout", "Stage", "X"]);
    expect(a.count).toEqual({ component: { all: 6, shown: 3 }, page: { all: 3, shown: 2 }, icon: { all: 4, shown: 3 } });
    expect(a.noNote).toEqual(["icons"]);
    expect(a.duplicate).toEqual(["nav"]);
  });

  test("check and the audit say what's missing, by level, with a fix for each", async () => {
    const root = withSheet();
    const fails = (await check({ root })).failures.filter((f) => f.rule.startsWith("sheet."));
    expect(fails.filter((f) => f.rule === "sheet.missing").map((f) => f.where).sort()).toEqual(["src/app/(shop)/pricing/page.tsx (/pricing)", "src/components/Button.tsx#IconButton", "src/components/Nav.tsx#X", "src/components/Stage.tsx#Stage", "src/app/layout.tsx#RootLayout"].sort());
    expect(fails.map((f) => f.rule)).toContain("sheet.note");
    expect(fails.map((f) => f.rule)).toContain("sheet.duplicate");
    const text = formatAudit(audit(root), "Gym");
    expect(text).toContain("Gym: the design sheet (src/design/Design.tsx) shows 3 of 6 components, 2 of 3 pages, 3 of 4 icons; 6 items.");
    expect(text).toContain("icons from lucide-react: X");
    expect(text).toContain("Left off on purpose: Telemetry (it draws nothing)");
    expect(compileBrief(root)).toContain("The design sheet (src/design/Design.tsx) shows 3 of 6 components, 2 of 3 pages, 3 of 4 icons. `gusteau sheet audit` lists the rest");
  });

  test("a sheet project.yaml doesn't name is found by its file name", () => {
    const root = nextApp();
    put(root, { "src/Design.tsx": SHEET });
    expect(audit(root).sheet).toEqual([join(root, "src", "Design.tsx")]);
  });

  test("an HTML sheet's items, and skip lines in either kind of comment", () => {
    expect(sheetItems(`<section class="d-item" data-item="card" data-title="Card" data-note="A card."></section><section data-item="row">`, "s.html")).toEqual([{ id: "card", file: "s.html", note: true }, { id: "row", file: "s.html", note: false }]);
    expect([...skipsIn(`<!-- gusteau-sheet-skip: Analytics, Seo — they draw nothing -->\n{/* gusteau-sheet-skip: Providers — context only */}`)]).toEqual([["Analytics", "they draw nothing"], ["Seo", "they draw nothing"], ["Providers", "context only"]]);
  });

  test("everything on it: no failures, and the audit says to look at it next", () => {
    const root = tmp();
    initProject(root, "a notes app");
    put(root, {
      "src/Card.tsx": `export function Card() { return <div />; }\n`,
      "design/Design.tsx": `import { Card } from "../src/Card";\nexport const D = () => <Item id="card" title="Card" note="A card."><Card /></Item>;\n`,
    });
    saveProject({ sheet: "design/Design.tsx" }, root);
    const a = audit(root);
    expect(auditFailures(a)).toEqual([]);
    expect(formatAudit(a, "Notes")).toContain("Everything the code has is on the sheet. Now look at it");
  });
});

describe("sheet init for the app's stack", () => {
  test("the stack is read from package.json", () => {
    const root = tmp();
    expect(detectStack(root)).toBe("html");
    for (const [deps, stack] of [[{ react: "19" }, "react-bun"], [{ react: "19", vite: "7" }, "vite"], [{ next: "16", react: "19" }, "next"]] as const) {
      writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: deps }));
      expect(detectStack(root)).toBe(stack);
    }
  });

  test("Next: a client sheet in src/design, a dev-only route, and the review handler at /api/design/*", () => {
    const root = nextApp();
    const s = initSheet(root);
    expect(s.stack).toBe("next");
    expect(s.sheet).toBe(join(root, "src", "design", "Design.tsx"));
    expect(readFileSync(s.sheet, "utf8").startsWith(`"use client";`)).toBe(true);
    const page = readFileSync(join(root, "src", "app", "design", "page.tsx"), "utf8");
    expect(page).toContain(`import { Design } from "../../design/Design";`);
    expect(page).toContain(`process.env.NODE_ENV === "production"`);
    const route = readFileSync(join(root, "src", "app", "api", "design", "[...path]", "route.ts"), "utf8");
    expect(route).toContain(`import { handleReview } from "../../../../design/review-handler";`);
    expect(route).toContain(`join(process.cwd(), "design/review.json")`);
    expect(loadProject(root)).toMatchObject({ sheet: ["src/design/Design.tsx", "src/app/design/page.tsx"], review: "design/review.json" });
    // lint-clean for Next: no setState in an effect, pictures allowed as <img>
    const text = readFileSync(s.sheet, "utf8");
    expect(text).not.toMatch(/useEffect\(\(\) => set\w+\(/);
    expect(text).toContain("eslint-disable @next/next/no-img-element");
    // a second init keeps the files the project already lists
    saveProject({ sheet: ["src/design/Design.tsx", "src/design/levels.tsx"] }, root);
    initSheet(root);
    expect(loadProject(root).sheet).toEqual(["src/design/Design.tsx", "src/app/design/page.tsx", "src/design/levels.tsx"]);
    // the route files it wrote aren't pieces of the app
    expect(audit(root).pieces.some((p) => p.route === "/design")).toBe(false);
  });

  test("Vite: an entry page, the dev-server plugin, and the app's own stylesheet imported", () => {
    const root = tmp();
    initProject(root, "a desktop chat app");
    put(root, {
      "package.json": JSON.stringify({ dependencies: { react: "19" }, devDependencies: { vite: "7" } }),
      "src/main.tsx": `import { createRoot } from "react-dom/client";\nimport "./styles.css";\nimport App from "./App";\n`,
      "src/styles.css": `:root { --bg: #000; }\n`,
    });
    const s = initSheet(root);
    expect(s.stack).toBe("vite");
    const sheet = readFileSync(s.sheet, "utf8");
    expect(sheet).toContain(`import "../styles.css"; // the app's own stylesheet`);
    expect(sheet).not.toContain("use client");
    expect(readFileSync(join(root, "design.html"), "utf8")).toContain(`src="/src/design/main.tsx"`);
    expect(readFileSync(join(root, "src", "design", "vite-plugin.ts"), "utf8")).toContain(`resolve(process.cwd(), "design/review.json")`);
    expect(s.next.join("\n")).toContain(`import { designSheet } from "./src/design/vite-plugin"`);
    // the sheet's own entry page isn't a page of the app
    expect(audit(root).pieces.filter((p) => p.kind === "page")).toEqual([]);
  });

  test("the frame's values are the platform's tokens, under names of its own", () => {
    const root = tmp();
    initProject(root, "a calm notes app");
    const t = loadTokens(root)!;
    const css = frameCss(t);
    expect(css).toContain(`--d-bg: ${t.color.bg};`);
    expect(css).toContain(`--d-s-1: ${t.space[0]}px;`);
    expect(css).toContain(`--d-r-lg: ${t.radius.lg}px;`);
    expect(css).not.toMatch(/--(color|space|radius)-/);
    const s = initSheet(root, { stack: "react-bun" });
    expect(readFileSync(join(dirname(s.sheet), "sheet.css"), "utf8")).toContain(css);
  });

  test("SwiftUI: a debug-only sheet screen in the app's own folder, posting to sheet serve", () => {
    const root = tmp();
    initProject(root, "an iPhone app");
    mkdirSync(join(root, "Quill.xcodeproj"));
    put(root, { "Quill/HomeView.swift": `import SwiftUI\nstruct HomeView: View { var body: some View { Image(systemName: "bolt") } }\n` });
    const s = initSheet(root);
    expect(s.stack).toBe("swiftui");
    expect(s.sheet).toBe(join(root, "Quill", "Design", "DesignSheet.swift"));
    const text = readFileSync(s.sheet, "utf8");
    expect(text).toContain("#if DEBUG");
    expect(text).toContain(` design sheet")`);
    expect(s.next.join("\n")).toContain("-design");
    // the sheet's own views aren't the app's; its items are read
    const a = audit(root);
    expect(a.pieces.map((p) => p.name)).toEqual(["HomeView", "bolt"]);
    expect(a.items.map((i) => i.id)).toEqual(["tokens/color", "atoms/symbols"]);
  });
});

describe("what building whole sheets turned up", () => {
  test("SwiftUI: generic views counted, private ones left to their parent, symbols handed over any way", () => {
    const root = tmp();
    initProject(root, "an iPhone app");
    put(root, { "App/Views.swift": `import SwiftUI
struct Composer<Field: View>: View { var body: some View { Image(systemName: stops ? "stop.fill" : "arrow.up") } }
struct RowGroup: View, Equatable { var body: some View { Label("Chats", systemImage: "bubble.left") } }
private struct Inner: View { var body: some View { Text("x") } }
fileprivate struct Other: View { var body: some View { Glyph(symbol: "bolt.horizontal") } }
` });
    const a = audit(root);
    expect(a.pieces.filter((p) => p.kind === "component").map((p) => p.name)).toEqual(["Composer", "RowGroup"]);
    expect(a.pieces.filter((p) => p.kind === "icon").map((p) => p.name).sort()).toEqual(["arrow.up", "bolt.horizontal", "bubble.left", "stop.fill"]);
  });

  test("SwiftUI sheet items, with their notes; ids built at run time aren't counted", () => {
    expect(sheetItems(`SheetItem(id: "atoms/eye", name: "Eye", note: "The mark.") { Eye() }
SheetItem(
  id: "atoms/skull",
  name: "Skull"
) { Skull() }
SheetItem(id: "pages/\\(id)", name: name, note: note) { }`, "S.swift")).toEqual([{ id: "atoms/eye", file: "S.swift", note: true }, { id: "atoms/skull", file: "S.swift", note: false }]);
  });

  test("a name the sheet declares itself hides the app's piece: the audit says so", () => {
    const root = tmp();
    initProject(root, "a notes app");
    put(root, {
      "src/Sheet.tsx": `export function Sheet() { return <div />; }\n`,
      "design/Design.tsx": `function Sheet() { return <Item id="x" title="X" note="n"><Sheet /></Item>; }\n`,
    });
    saveProject({ sheet: "design/Design.tsx" }, root);
    const a = audit(root);
    expect(a.missing.map((p) => [p.name, p.clash])).toEqual([["Sheet", true]]);
    expect(auditFailures(a)[0]!.fix).toContain("import { Sheet as AppSheet }");
    expect(formatAudit(a, "Notes")).toContain("Names the sheet declares itself, hiding the app's own: Sheet (src/Sheet.tsx)");
  });

  test("every file in the sheet's own folder is part of it, and check leaves the sheet's stand-in values alone", async () => {
    const root = tmp();
    initProject(root, "a notes app");
    put(root, {
      "src/Card.tsx": `export function Card() { return <div />; }\n`,
      "src/design/Design.tsx": `import { Levels } from "./levels";\nexport const D = () => <Levels />;\n`,
      "src/design/levels.tsx": `import { Card } from "../Card";\nexport const Levels = () => <Item id="card" title="Card" note="A card."><div style={{ padding: 13, color: "#ff00aa" }}><Card /></div></Item>;\n`,
    });
    saveProject({ sheet: "src/design/Design.tsx" }, root);
    const a = audit(root);
    expect(a.missing).toEqual([]);
    expect(a.items.map((i) => i.id)).toEqual(["card"]);
    expect(a.listed).toEqual([join(root, "src", "design", "Design.tsx")]);
    expect((await check({ root })).failures).toEqual([]);
  });

  test("check reads Swift: paddings, spacings, corners and font sizes off the scale", async () => {
    const root = tmp();
    initProject(root, "an iPhone app");
    put(root, { "App/Row.swift": `import SwiftUI
struct Row: View { var body: some View {
  HStack(spacing: 6) { Text("x").font(.system(size: 15)) }
    .padding(.horizontal, 11)
    .background(.gray, in: .rect(cornerRadius: 18))
} }
` });
    saveProject({ sheet: "App/Design/DesignSheet.swift" }, root);
    const values = (await check({ root })).failures.filter((f) => f.rule === "values.tokens").map((f) => f.message);
    expect(values).toEqual(expect.arrayContaining(["spacing 6 isn't a token", "size 15 isn't a token", "padding 11 isn't a token", "cornerRadius 18 isn't a token"]));
  });
});

describe("the review endpoint", () => {
  test("runs on node:fs alone: GET, POST with a picture, and the picture back", async () => {
    const { handleReview } = await import("../src/core/review-handler");
    const file = join(tmp(), "design", "review.json");
    const post = (body: unknown) => handleReview(new Request("http://x/api/design/review", { method: "POST", body: JSON.stringify(body) }), file);
    expect(await (await handleReview(new Request("http://x/api/design/review"), file))!.json()).toEqual({ items: {} });
    const png = "data:image/png;base64," + Buffer.from("png!").toString("base64");
    const r = await (await post({ id: "card", verdict: "change", text: " tighter ", images: [png] }))!.json() as any;
    expect(r.items.card).toMatchObject({ verdict: "change", thread: [{ author: "you", text: "tighter" }] });
    const shot = r.items.card.thread[0].images[0];
    const back = await handleReview(new Request(`http://x/api/design/shot?name=${encodeURIComponent(shot)}`), file);
    expect(back!.headers.get("content-type")).toBe("image/png");
    expect(await back!.text()).toBe("png!");
    expect(await handleReview(new Request("http://x/elsewhere"), file)).toBeNull();
  });
});
