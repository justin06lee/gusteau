import { formOf, loadProject, platformOf, productRoot, saveProject, type Form } from "./project";
import type { Rule } from "./rules";

/** What a project is decides which rules bend: its theme, not a global default. */
export type Kind = "product" | "marketing" | "terminal";
export const KINDS: Kind[] = ["product", "marketing", "terminal"];

export const KIND_NOTES: Record<Kind, string> = {
  product: "A product screen: restraint applies in full.",
  marketing: "A marketing site: atmosphere is allowed (illustration, texture, depth, motion for mood). Readability and contrast still hold.",
  terminal: "A terminal app: sizes are cells and the font is the terminal's. Contrast, one accent and one goal per screen still hold.",
};

/** Rules that don't apply to a kind, unless a rule lists its own `kinds`. */
const BENDS: Record<Kind, string[]> = {
  product: [],
  marketing: [],
  terminal: ["spacing.grid", "type.families", "type.body", "type.leading", "shape.radius", "motion.duration", "touch.target"],
};

export const appliesTo = (r: { id?: string; kinds?: Kind[] }, kind: Kind) =>
  r.kinds?.length ? r.kinds.includes(kind) : !BENDS[kind].includes(r.id ?? "");

export const FORM_NOTES: Record<Form, string> = {
  web: "A website: a pointer or a finger, from phone width up.",
  desktop: "A desktop app: a pointer and a keyboard. Denser, smaller type, click targets sized for a pointer, shortcuts for what is done often.",
  mobile: "A mobile app: fingers. Tap targets for a thumb, one column, the main action within reach at the bottom of the screen.",
};

/** What a platform's form changes in a rule: a desktop app is read closer, in smaller type, with a pointer. */
const FORM_LIMITS: Record<Form, Record<string, Partial<Rule>>> = {
  web: {},
  desktop: { "type.body": { min: 13, says: "Body text is at least 13px" }, "touch.target": { min: 24, says: "Click targets are at least 24px" } },
  mobile: { "touch.target": { min: 44, says: "Tap targets are at least 44px" } },
};

/** The rules for a kind of project on a platform's form. */
export const rulesFor = (rules: Rule[], kind: Kind, form?: Form) =>
  rules.filter((r) => appliesTo(r, kind)).map((r) => (form && FORM_LIMITS[form][r.id] ? { ...r, ...FORM_LIMITS[form][r.id] } : r));

/** The project's declared kind; a platform that declares none has its product's; projects that never declared one are products. */
export function loadKind(root?: string): Kind {
  const k = loadProject(root).kind ?? loadProject(productRoot(root)).kind;
  return KINDS.includes(k as Kind) ? (k as Kind) : "product";
}

/** A platform's form, if this is a platform. */
export function loadForm(root?: string): Form | undefined {
  const p = loadProject(root);
  return p.form ?? (p.platform ? formOf(p.platform) : undefined);
}
export const saveKind = (kind: Kind, root?: string) => saveProject({ kind }, root);

/** The kind a request implies: "a TUI for…" is a terminal app, "a landing page" is marketing. */
export function kindFrom(request: string): Kind {
  if (/\b(tui|terminal|cli|command[- ]line|console app|ncurses|ratatui)\b/i.test(request)) return "terminal";
  if (/\b(landing page|marketing|homepage for|launch page|brochure|promo|portfolio)\b/i.test(request)) return "marketing";
  return "product";
}
