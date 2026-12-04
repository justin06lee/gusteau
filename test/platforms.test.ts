import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileBrief } from "../src/core/brief";
import { check } from "../src/core/check";
import { exportTokens } from "../src/core/export";
import { initProject } from "../src/core/init";
import { loadForm, rulesFor } from "../src/core/kind";
import { addPlatform } from "../src/core/platform";
import { effectivePrefs, loadPrefs, observe } from "../src/core/prefs";
import { loadProject, platformRoots, productRoot, projectName, resolveRoot, saveProject } from "../src/core/project";
import { inbox } from "../src/core/review";
import { loadRules } from "../src/core/rules";
import { initSheet } from "../src/core/sheet";
import { loadTokens, validateTokens } from "../src/core/tokens";

const tmp = () => mkdtempSync(join(tmpdir(), "gusteau-"));
const put = (root: string, file: string, text: string) => {
  mkdirSync(join(root, file, ".."), { recursive: true });
  writeFileSync(join(root, file), text);
};
/** A product that ships as a website, a desktop app and a mobile app. */
function product(name = "Quill") {
  const root = tmp();
  initProject(root, `a calm notes app called ${name}`);
  for (const p of ["web", "desktop", "mobile"]) addPlatform(root, p);
  return root;
}
const at = (root: string, p: string) => resolveRoot(root, p);

beforeEach(() => { process.env.GUSTEAU_HOME = tmp(); });

describe("platforms", () => {
  test("each platform is its own folder with its own tokens: the product's brand at the platform's scale", () => {
    const root = product();
    expect(platformRoots(root).map((p) => [p.name, p.form])).toEqual([["web", "web"], ["desktop", "desktop"], ["mobile", "mobile"]]);
    const brand = loadTokens(root)!;
    const [web, desktop, mobile] = ["web", "desktop", "mobile"].map((p) => loadTokens(at(root, p))!);
    for (const t of [web, desktop, mobile]) {
      expect(t.color).toEqual(brand.color);
      expect(t.font).toEqual(brand.font);
      expect(t.radius).toEqual(brand.radius);
    }
    expect(web.type).toEqual(brand.type);
    expect(desktop!.type.body).toBe(13);
    expect(desktop!.space).toEqual([4, 8, 12, 16, 32]);
    expect(desktop!.target).toBe(28);
    expect(mobile!.target).toBe(44);
    // each holds to the rules for its form: 13px body is right on a desktop, not on the web
    for (const p of ["web", "desktop", "mobile"]) {
      const r = at(root, p);
      expect(validateTokens(loadTokens(r)!, rulesFor(loadRules(), "product", loadForm(r)))).toEqual([]);
    }
    expect(validateTokens(desktop!, rulesFor(loadRules(), "product", "web")).map((f) => f.rule)).toContain("type.body");
    expect(projectName(at(root, "mobile"))).toBe("Quill");
    expect(productRoot(at(root, "mobile"))).toBe(productRoot(root));
  });

  test("a platform goes where its code is, when there is a folder for it", () => {
    const root = tmp();
    initProject(root, "a shop");
    mkdirSync(join(root, "apps", "ios"), { recursive: true });
    const p = addPlatform(root, "ios");
    expect(p).toMatchObject({ root: join(root, "apps", "ios"), form: "mobile" });
    expect(loadProject(root).platforms).toEqual({ ios: "apps/ios" });
    expect(addPlatform(root, "site", { dir: "platforms/site", form: "web" }).root).toBe(join(root, "platforms", "site"));
    expect(() => addPlatform(root, "other", { dir: "apps/ios" })).toThrow(/already the ios platform/);
    expect(() => addPlatform(tmp(), "web")).toThrow(/gusteau init/);
    expect(() => resolveRoot(root, "android")).toThrow(/this product has ios, site/);
  });

  test("one sheet per platform, never one merged sheet", async () => {
    const root = product();
    expect(() => initSheet(root)).toThrow(/each gets its own sheet/);
    for (const p of ["web", "desktop", "mobile"]) {
      const s = initSheet(at(root, p), { stack: "html" });
      expect(s.sheet).toBe(join(at(root, p), "design", "sheet.html"));
      expect(readFileSync(s.sheet, "utf8")).toContain(`Quill ${p} design sheet`);
      expect(readFileSync(join(at(root, p), "design", "tokens.css"), "utf8")).toContain(`--type-body: ${loadTokens(at(root, p))!.type.body}px`);
      expect((await check({ root: at(root, p) })).failures).toEqual([]);
    }
  });

  test("each platform's code is checked against its own tokens, and the product's leaves them out", async () => {
    const root = product();
    put(at(root, "desktop"), "src/sidebar.css", ".row { font-size: 13px; padding: 32px; }\n");
    put(at(root, "web"), "src/page.css", ".row { font-size: 13px; }\n");
    expect((await check({ root: at(root, "desktop") })).failures.filter((f) => f.severity > 0)).toEqual([]);
    expect((await check({ root: at(root, "web") })).failures.map((f) => f.message)).toEqual(["font-size 13px copies a token value"]);
    // 32 is on the desktop's space scale, not the web's
    put(at(root, "web"), "src/page.css", ".row { padding: 32px; }\n");
    expect((await check({ root: at(root, "web") })).failures.map((f) => f.message)).toEqual(["padding 32px isn't a token"]);
    expect((await check({ root })).scanned.files).toBe(0);
  });

  test("each platform's brief is its own, with the product's taste", () => {
    const root = product();
    const mobile = compileBrief(at(root, "mobile"));
    expect(mobile).toContain("Platform: mobile. A mobile app");
    expect(mobile).toContain("The product also ships as web, desktop");
    expect(mobile).toContain("## This platform: mobile");
    expect(mobile).toContain(`space ${loadTokens(at(root, "mobile"))!.space.join(" ")}`);
    expect(mobile).toContain("tap targets ≥44px");
    expect(compileBrief(at(root, "desktop"))).toContain("body ≥13px");
    const top = compileBrief(root);
    expect(top).toContain("## Platforms\n- web (web): platforms/web");
    expect(top).toContain("--platform <name>");
  });

  test("taste said on one platform stays there; two platforms agreeing make it the product's", () => {
    const root = product();
    const m = observe({ says: "Bottom sheets, not dialogs", topic: "dialogs.bottom-sheet", item: "organisms-dialog", quote: "make it slide up from the bottom" }, at(root, "mobile"));
    expect(m.pref.scope).toBe("platform");
    expect(m.pref.evidence?.[0]).toMatchObject({ project: "Quill", platform: "mobile" });
    expect(loadPrefs("platform", at(root, "mobile"))).toHaveLength(1);
    expect(loadPrefs("project", root)).toEqual([]);
    expect(compileBrief(at(root, "desktop"))).not.toContain("Bottom sheets");

    observe({ says: "Ghost buttons", topic: "buttons.ghost", item: "atoms-buttons" }, at(root, "web"));
    const d = observe({ says: "Ghost buttons, words alone", topic: "buttons.ghost", item: "atoms-buttons" }, at(root, "desktop"));
    expect(d.shared).toEqual([expect.objectContaining({ scope: "project", from: ["web", "desktop"] })]);
    // the product's now, so every platform's brief carries it, once, as the product's
    const mobile = compileBrief(at(root, "mobile"));
    expect(mobile).toMatch(/## This product, on every platform\n- Ghost buttons/);
    expect(effectivePrefs(at(root, "web")).platform).toEqual([]);
    // two platforms of one product are one project: nothing is global yet
    expect(d.promoted).toEqual([]);
    expect(loadPrefs("global")).toEqual([]);
  });

  test("a second product agreeing makes it global", () => {
    const a = product("Quill");
    observe({ says: "Ghost buttons", topic: "buttons.ghost" }, at(a, "web"));
    observe({ says: "Ghost buttons", topic: "buttons.ghost" }, at(a, "mobile"));
    const b = tmp();
    saveProject({ name: "Ledger" }, b);
    expect(observe({ says: "Ghost buttons please", topic: "buttons.ghost" }, b).promoted).toEqual([expect.objectContaining({ scope: "global", from: ["Quill", "Ledger"] })]);
  });

  test("each platform's sheet has its own review", () => {
    const root = product();
    for (const p of ["web", "mobile"]) initSheet(at(root, p), { stack: "html" });
    put(at(root, "mobile"), "design/review.json", JSON.stringify({ items: { "atoms-tabbar": { verdict: "change", thread: [{ author: "you", text: "icons only in the tab bar", at: "2026-12-04T10:00:00Z" }] } } }));
    expect(inbox(at(root, "mobile")).items.map((i) => i.id)).toEqual(["atoms-tabbar"]);
    expect(inbox(at(root, "web")).items).toEqual([]);
    expect(existsSync(join(at(root, "web"), "design", "review.json"))).toBe(true);
  });

  test("exported tokens differ per platform", () => {
    const root = product();
    expect(exportTokens(loadTokens(at(root, "desktop"))!, "css")).toContain("--target: 28px");
    expect(exportTokens(loadTokens(at(root, "mobile"))!, "css")).toContain("--target: 44px");
  });
});
