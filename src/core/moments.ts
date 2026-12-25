import { join } from "node:path";
import { globalHome, readYaml, slugify, writeYaml } from "./store";

/**
 * The moments of using a thing: what the user goes through, in the order they go through it. How something works
 * is always about one of them ("when it fails", "while I wait"), so taste about behaviour is kept by moment, and
 * an agent building a piece can look up every moment that piece has. The list is the user's to add to
 * (`~/.gusteau/moments.yaml`); these are where it starts.
 *
 * `asks` is what a design has to answer there. `usual` is the UI that usually carries it, by circumstance: what to
 * reach for where the user's own taste says nothing yet. Their taste always comes before it.
 */
export type Moment = { name: string; is: string; asks?: string[]; usual?: string[]; words?: string[] };

export const STARTER_MOMENTS: Moment[] = [
  {
    name: "always", is: "What holds the whole time: how much there is to take in, how alike things work.",
    asks: ["What is this screen for, in one sentence?", "What could go without anyone missing it?", "Does the same thing work the same way everywhere it appears?"],
    usual: ["one goal: one filled action, the rest quieter", "the same job in two places: the same component"],
    words: ["ux", "consistency", "simplicity", "flow"],
  },
  {
    name: "start", is: "Opening it: the first time ever, and every time after.",
    asks: ["What can be done in the first minute, with nothing set up?", "What is asked before anything is given?", "Where does it open the tenth time?"],
    usual: ["nothing to set up: straight into the main screen", "a setup that can't be skipped: one question a screen, with a way back", "every time after: where they left off"],
    words: ["onboarding", "welcome", "launch"],
  },
  {
    name: "find", is: "Getting to a thing: where it lives, moving between places, searching.",
    asks: ["Where would they look first?", "How many steps is the most used thing away?", "How do they know where they are?"],
    usual: ["up to five places: tabs or a short sidebar, all visible", "many things of one kind: a list with a search that filters as they type", "a power user's jump: one key opens a palette"],
    words: ["search", "navigation", "shortcuts", "keyboard"],
  },
  {
    name: "choose", is: "Picking one or some out of what is there.",
    asks: ["What is picked when they pick nothing?", "Can the common choice be made without opening anything?"],
    usual: ["two to four: all shown, side by side", "five to ten: a menu", "more: a menu with a search in it", "on or off, at once: a switch"],
    words: ["picker", "defaults", "selecting"],
  },
  {
    name: "enter", is: "Giving it something: typing, pasting, dropping a file, filling a form.",
    asks: ["What does it already know and need not ask?", "What happens to a half-written thing when they leave?", "When do they learn that a value is wrong?"],
    usual: ["one short value: edited where it is shown", "several that belong together: one form, one column", "a wrong value: said under its field, once they leave it", "a file: dropped anywhere on the thing it is for"],
    words: ["forms", "typing", "editing"],
  },
  {
    name: "act", is: "Doing something to a thing: where the action sits, and how it is reached.",
    asks: ["Can it be done on the thing itself?", "What is the fastest way for someone who does it fifty times a day?", "What happens on a second press?"],
    usual: ["the main one: a button in view", "one of several on a row: behind its menu, or on hover", "done often: a key too", "moving a thing: drag it"],
    words: ["actions", "gestures", "dragging"],
  },
  {
    name: "respond", is: "What shows the moment something was done.",
    asks: ["What changes in the first tenth of a second?", "How do they know it worked without looking elsewhere?"],
    usual: ["the thing changed is in view: it changes, nothing else", "nothing visible changed (copied, saved): the control itself confirms, then goes back", "it happened somewhere else: a short toast that links there"],
    words: ["feedback", "saving", "save", "response", "confirmation"],
  },
  {
    name: "wait", is: "While it loads or works: what shows, what can be done meanwhile.",
    asks: ["Can it show what it has before it has everything?", "How long, and do they know that?", "Can they leave, or stop it?"],
    usual: ["under a second: nothing but the pressed state", "a few seconds: the control or the region it fills shows it is working", "longer: how far along, what it is doing, and a way to stop", "a list or page: its own shape, filling in"],
    words: ["loading", "progress", "streaming", "latency"],
  },
  {
    name: "empty", is: "When there is nothing yet, or nothing matches.",
    asks: ["What would make it not empty, and can they do that from here?", "Is it empty, or not loaded, or filtered out?"],
    usual: ["never used: one line and the action that fills it", "no match: what was looked for, and a way to clear it", "all done: say so, and nothing more"],
    words: ["empty-state", "blank"],
  },
  {
    name: "fail", is: "When it goes wrong: a mistake of theirs, a fault of ours, no connection.",
    asks: ["Can it fix itself without a word?", "What did they lose?", "What is the one thing to do next?"],
    usual: ["it may pass (network, limits): retry quietly, say so only if it lasts", "their value: at the field, in plain words", "one action failed: at that action, with a way to try again", "nothing works: the whole region says what happened and what to do"],
    words: ["errors", "error", "offline", "recovery", "limits"],
  },
  {
    name: "undo", is: "Removing, leaving, taking back: anything that could be lost.",
    asks: ["Can it be taken back?", "If it can't, do they know before they press?", "What survives closing the window?"],
    usual: ["can be taken back: do it at once, offer Undo", "can't, and it matters: a short question naming the thing", "an edit in progress: keep it as a draft, ask nothing"],
    words: ["confirm", "removing", "deleting", "drafts", "cancel"],
  },
  {
    name: "read", is: "Taking something in: what comes first, how deep it goes.",
    asks: ["What do they need in one look?", "What can wait for a click?", "Is it shown as a thing to read, or as data?"],
    usual: ["a detail of one item: on hover, or by opening it", "a level deeper: the same place, one click in", "long and growing (a log, a chat): follows the newest until they scroll away"],
    words: ["detail", "reading", "disclosure"],
  },
  {
    name: "ask", is: "What it asks of them, and what it works out or does by itself.",
    asks: ["Could it find this out?", "Is there a choice right for nearly everyone?", "Does this button exist only because we didn't do it ourselves?"],
    usual: ["one choice fits most: make it, let it be changed later", "it can happen by itself: no button", "it truly needs them: one question, at the moment it matters"],
    words: ["automation", "permissions", "prompts", "questions"],
  },
  {
    name: "interrupt", is: "When it speaks first: news, a prompt, something that finished.",
    asks: ["Does it have to be now?", "Can they carry on without answering?"],
    usual: ["needs an answer to go on: a dialog", "good to know: a mark on the thing it is about", "finished while they were away: a notification that opens it"],
    words: ["notifications", "announcements", "updates"],
  },
  {
    name: "return", is: "Coming back: after a reload, a day, or on another device.",
    asks: ["What is still where they left it?", "What moved on without them, and do they see it?"],
    usual: ["a reload: the same place, scroll and half-written text", "a day: where they were, with what is new marked", "another device: the same thing, that device's shape"],
    words: ["resume", "sync", "persistence", "continuity"],
  },
];

const path = () => join(globalHome(), "moments.yaml");
/** The starter moments, with the user's own added, or in place of one by the same name. */
export function loadMoments(): Moment[] {
  const own = readYaml<Moment[]>(path(), []);
  return [...STARTER_MOMENTS.map((m) => ({ ...m, ...own.find((o) => o.name === m.name) })), ...own.filter((o) => !STARTER_MOMENTS.some((m) => m.name === o.name))];
}

/** Add a moment, or change what one is. */
export function saveMoment(m: Partial<Moment> & { name: string }): Moment {
  const name = slugify(m.name);
  if (!name) throw new Error("a moment needs a name");
  const own = readYaml<Moment[]>(path(), []);
  const next = { ...own.find((o) => o.name === name), ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)), name } as Moment;
  if (!next.is && !STARTER_MOMENTS.some((x) => x.name === name)) throw new Error(`say what the moment "${name}" is: --is "<one line>"`);
  writeYaml(path(), [...own.filter((o) => o.name !== name), next]);
  return loadMoments().find((x) => x.name === name)!;
}

/** The moment a word names: a moment itself ("wait"), or a word for one ("loading"). */
export function momentNamed(word: string | undefined, all = loadMoments()): Moment | undefined {
  if (!word) return undefined;
  const w = slugify(word);
  return all.find((m) => m.name === w) ?? all.find((m) => m.words?.some((x) => slugify(x) === w));
}
