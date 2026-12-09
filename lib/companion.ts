/**
 * The writing companion: a small character who writes beside the writer. The writer sets a goal
 * (words to write, or minutes to spend writing) and ticks off sections as they finish them. Both
 * earn stars, and stars unlock more ways to dress the companion and its desk.
 *
 * Everything here is plain data and pure functions. Nothing about the writer's text is kept: only
 * counts, the goal, and which sections were ticked.
 */

export const COMPANION_SLOTS = ["character", "sweater", "tool", "hat", "scene"] as const;
export type CompanionSlot = (typeof COMPANION_SLOTS)[number];
/** Desk extras are separate: any number of the ones owned can be out at once. */
export type CompanionGroup = CompanionSlot | "extra";

export interface CompanionItem {
  id: string;
  group: CompanionGroup;
  name: string;
  /** Stars to unlock. Zero means it is there from the start. */
  cost: number;
}

export const GROUP_LABELS: Record<CompanionGroup, string> = {
  character: "Companion",
  sweater: "Sweater",
  tool: "Writes with",
  hat: "Wearing",
  extra: "On the desk",
  scene: "Room",
};

export const COMPANION_ITEMS: CompanionItem[] = [
  { id: "bear", group: "character", name: "Bear", cost: 0 },
  { id: "cat", group: "character", name: "Cat", cost: 2 },
  { id: "bunny", group: "character", name: "Rabbit", cost: 2 },
  { id: "fox", group: "character", name: "Fox", cost: 3 },

  { id: "sage", group: "sweater", name: "Sage", cost: 0 },
  { id: "oat", group: "sweater", name: "Oat", cost: 0 },
  { id: "rust", group: "sweater", name: "Rust", cost: 1 },
  { id: "plum", group: "sweater", name: "Plum", cost: 1 },
  { id: "sky", group: "sweater", name: "Sky", cost: 1 },
  { id: "ink", group: "sweater", name: "Ink", cost: 2 },

  { id: "notebook", group: "tool", name: "Notebook and pencil", cost: 0 },
  { id: "laptop", group: "tool", name: "Laptop", cost: 2 },
  { id: "typewriter", group: "tool", name: "Typewriter", cost: 3 },
  { id: "quill", group: "tool", name: "Quill and ink", cost: 3 },

  { id: "none", group: "hat", name: "Nothing", cost: 0 },
  { id: "glasses", group: "hat", name: "Glasses", cost: 1 },
  { id: "beanie", group: "hat", name: "Beanie", cost: 1 },
  { id: "headphones", group: "hat", name: "Headphones", cost: 2 },
  { id: "beret", group: "hat", name: "Beret", cost: 2 },

  { id: "mug", group: "extra", name: "Mug of tea", cost: 0 },
  { id: "plant", group: "extra", name: "Plant", cost: 1 },
  { id: "books", group: "extra", name: "Stack of books", cost: 1 },
  { id: "lamp", group: "extra", name: "Desk lamp", cost: 2 },
  { id: "candle", group: "extra", name: "Candle", cost: 2 },

  { id: "plain", group: "scene", name: "Quiet wall", cost: 0 },
  { id: "shelf", group: "scene", name: "Bookshelf", cost: 2 },
  { id: "rain", group: "scene", name: "Rainy window", cost: 3 },
  { id: "sunrise", group: "scene", name: "Sunrise window", cost: 3 },
  { id: "lights", group: "scene", name: "String lights", cost: 3 },
];

export type CompanionLook = Record<CompanionSlot, string> & { extras: string[] };

export type GoalKind = "words" | "minutes";

export interface CompanionGoal {
  kind: GoalKind;
  /** Words to write, or minutes to spend writing. */
  target: number;
  /** Words written, or milliseconds spent, so far. */
  progress: number;
  /** Stars it is worth, fixed when the goal is set. */
  stars: number;
  /** Whether the timer of a minutes goal is running. */
  running: boolean;
  done: boolean;
}

export interface CompanionState {
  version: 1;
  name: string;
  /** Stars not yet spent. */
  stars: number;
  owned: string[];
  look: CompanionLook;
  goal: CompanionGoal | null;
  /** The project and word count last seen, so only words added after that are counted. */
  seen: { projectId: string; words: number } | null;
  /** Sections ticked as finished, by project. */
  finished: Record<string, string[]>;
  /** Sections that have already earned their stars, as `projectId:sectionId`, so each earns once. */
  rewarded: string[];
  goalsMet: number;
  /** The latest thing that earned stars, shown until it is dismissed. */
  cheer: { text: string; stars: number } | null;
}

export const NAME_LIMIT = 24;
export const WORD_GOAL = { min: 50, max: 5000, choices: [100, 250, 500] };
export const MINUTE_GOAL = { min: 5, max: 180, choices: [10, 25, 45] };
export const SECTION_STARS = 2;
/** A section needs at least this many words before it can be ticked as finished. */
export const SECTION_MIN_WORDS = 20;
const REWARDED_LIMIT = 2000;

const FREE = COMPANION_ITEMS.filter((item) => item.cost === 0).map((item) => item.id);

export function defaultCompanion(): CompanionState {
  return {
    version: 1,
    name: "Pip",
    stars: 0,
    owned: [...FREE],
    look: { character: "bear", sweater: "sage", tool: "notebook", hat: "none", scene: "plain", extras: ["mug"] },
    goal: null,
    seen: null,
    finished: {},
    rewarded: [],
    goalsMet: 0,
    cheer: null,
  };
}

export function companionItem(id: string, group: CompanionGroup) {
  return COMPANION_ITEMS.find((item) => item.id === id && item.group === group) ?? null;
}

function clampInt(value: unknown, min: number, max: number, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Stars a goal is worth: bigger goals earn more. */
export function goalStars(kind: GoalKind, target: number) {
  if (kind === "words") return target >= 500 ? 3 : target >= 250 ? 2 : 1;
  return target >= 40 ? 3 : target >= 20 ? 2 : 1;
}

function clampTarget(kind: GoalKind, target: number) {
  const range = kind === "words" ? WORD_GOAL : MINUTE_GOAL;
  return clampInt(target, range.min, range.max, range.choices[1]);
}

/** Repairs saved state. Anything unknown, locked, or out of range falls back to a safe value. */
export function normalizeCompanion(raw: unknown): CompanionState {
  const base = defaultCompanion();
  if (!raw || typeof raw !== "object") return base;
  const data = raw as Record<string, unknown>;

  const owned = new Set(FREE);
  if (Array.isArray(data.owned)) {
    for (const id of data.owned) {
      if (typeof id === "string" && COMPANION_ITEMS.some((item) => item.id === id)) owned.add(id);
    }
  }
  const savedLook = data.look && typeof data.look === "object" ? (data.look as Record<string, unknown>) : {};
  const look = { ...base.look };
  for (const slot of COMPANION_SLOTS) {
    const id = savedLook[slot];
    if (typeof id === "string" && owned.has(id) && companionItem(id, slot)) look[slot] = id;
  }
  if (Array.isArray(savedLook.extras)) {
    look.extras = [...new Set(savedLook.extras)].filter(
      (id): id is string => typeof id === "string" && owned.has(id) && companionItem(id, "extra") !== null,
    );
  }

  let goal: CompanionGoal | null = null;
  if (data.goal && typeof data.goal === "object") {
    const saved = data.goal as Record<string, unknown>;
    const kind: GoalKind = saved.kind === "minutes" ? "minutes" : "words";
    const target = clampTarget(kind, typeof saved.target === "number" ? saved.target : NaN);
    const limit = kind === "words" ? target : target * 60_000;
    const done = saved.done === true;
    goal = {
      kind,
      target,
      progress: done ? limit : clampInt(saved.progress, 0, limit, 0),
      stars: goalStars(kind, target),
      // A timer never resumes by itself after the page was closed.
      running: false,
      done,
    };
  }

  const finished: Record<string, string[]> = {};
  if (data.finished && typeof data.finished === "object") {
    for (const [project, ids] of Object.entries(data.finished as Record<string, unknown>).slice(0, 200)) {
      if (!Array.isArray(ids)) continue;
      const clean = [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length <= 80))].slice(0, 100);
      if (clean.length > 0) finished[project.slice(0, 80)] = clean;
    }
  }
  const seen = data.seen && typeof data.seen === "object" ? (data.seen as Record<string, unknown>) : null;
  const cheer = data.cheer && typeof data.cheer === "object" ? (data.cheer as Record<string, unknown>) : null;

  return {
    version: 1,
    name: typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, NAME_LIMIT) : base.name,
    stars: clampInt(data.stars, 0, 9999, 0),
    owned: COMPANION_ITEMS.filter((item) => owned.has(item.id)).map((item) => item.id),
    look,
    goal,
    seen:
      seen && typeof seen.projectId === "string" ? { projectId: seen.projectId, words: clampInt(seen.words, 0, 10_000_000, 0) } : null,
    finished,
    rewarded: Array.isArray(data.rewarded)
      ? [...new Set(data.rewarded.filter((key): key is string => typeof key === "string"))].slice(-REWARDED_LIMIT)
      : [],
    goalsMet: clampInt(data.goalsMet, 0, 100_000, 0),
    cheer:
      cheer && typeof cheer.text === "string" ? { text: cheer.text.slice(0, 200), stars: clampInt(cheer.stars, 0, 99, 0) } : null,
  };
}

/** Starts a goal, replacing any goal already there. A minutes goal starts with its timer running. */
export function setGoal(state: CompanionState, kind: GoalKind, target: number): CompanionState {
  const size = clampTarget(kind, target);
  return {
    ...state,
    goal: { kind, target: size, progress: 0, stars: goalStars(kind, size), running: kind === "minutes", done: false },
    cheer: null,
  };
}

export function clearGoal(state: CompanionState): CompanionState {
  return state.goal ? { ...state, goal: null } : state;
}

export function setTimerRunning(state: CompanionState, running: boolean): CompanionState {
  const goal = state.goal;
  if (!goal || goal.kind !== "minutes" || goal.done || goal.running === running) return state;
  return { ...state, goal: { ...goal, running } };
}

function advance(state: CompanionState, goal: CompanionGoal, amount: number): CompanionState {
  const limit = goal.kind === "words" ? goal.target : goal.target * 60_000;
  const progress = Math.min(limit, goal.progress + amount);
  if (progress < limit) return { ...state, goal: { ...goal, progress } };
  const what = goal.kind === "words" ? `${goal.target} words written` : `${goal.target} minutes of writing`;
  return {
    ...state,
    goal: { ...goal, progress: limit, running: false, done: true },
    stars: state.stars + goal.stars,
    goalsMet: state.goalsMet + 1,
    cheer: { text: `Goal met: ${what}.`, stars: goal.stars },
  };
}

/**
 * Tells the companion how many words the open project has now. Words added since the last look
 * count toward a words goal. Words removed are not taken back, and opening a different project
 * only moves the starting point.
 */
export function noteWords(state: CompanionState, projectId: string, words: number): CompanionState {
  const seen = state.seen;
  if (seen && seen.projectId === projectId && seen.words === words) return state;
  const added = seen && seen.projectId === projectId ? Math.max(0, words - seen.words) : 0;
  const next = { ...state, seen: { projectId, words } };
  const goal = state.goal;
  if (added === 0 || !goal || goal.kind !== "words" || goal.done) return next;
  return advance(next, goal, added);
}

/** Adds time to a running minutes goal. */
export function noteTime(state: CompanionState, ms: number): CompanionState {
  const goal = state.goal;
  if (!goal || goal.kind !== "minutes" || goal.done || !goal.running || !(ms > 0)) return state;
  return advance(state, goal, ms);
}

export function isFinished(state: CompanionState, projectId: string, sectionId: string) {
  return (state.finished[projectId] ?? []).includes(sectionId);
}

/**
 * Ticks or unticks a section. The first time a section is ticked it earns stars. Unticking keeps
 * them, and ticking it again does not earn them twice.
 */
export function setSectionFinished(
  state: CompanionState,
  projectId: string,
  sectionId: string,
  title: string,
  finished: boolean,
): CompanionState {
  const current = state.finished[projectId] ?? [];
  if (current.includes(sectionId) === finished) return state;
  const ids = finished ? [...current, sectionId] : current.filter((id) => id !== sectionId);
  const all = { ...state.finished };
  if (ids.length > 0) all[projectId] = ids;
  else delete all[projectId];
  const key = `${projectId}:${sectionId}`;
  if (!finished || state.rewarded.includes(key)) return { ...state, finished: all };
  return {
    ...state,
    finished: all,
    rewarded: [...state.rewarded, key].slice(-REWARDED_LIMIT),
    stars: state.stars + SECTION_STARS,
    cheer: { text: `Section finished: ${title.trim() || "Untitled section"}.`, stars: SECTION_STARS },
  };
}

export function dismissCheer(state: CompanionState): CompanionState {
  return state.cheer ? { ...state, cheer: null } : state;
}

export function isOwned(state: CompanionState, id: string) {
  return state.owned.includes(id);
}

/** Spends stars on an item and puts it on. Returns the same state when it cannot be afforded. */
export function unlockItem(state: CompanionState, id: string, group: CompanionGroup): CompanionState {
  const item = companionItem(id, group);
  if (!item || isOwned(state, id) || state.stars < item.cost) return state;
  return wearItem({ ...state, stars: state.stars - item.cost, owned: [...state.owned, id] }, id, group);
}

/** Puts on an owned item. A desk extra is put out, or put away if it is already out. */
export function wearItem(state: CompanionState, id: string, group: CompanionGroup): CompanionState {
  if (!companionItem(id, group) || !isOwned(state, id)) return state;
  if (group === "extra") {
    const out = state.look.extras.includes(id);
    return { ...state, look: { ...state.look, extras: out ? state.look.extras.filter((item) => item !== id) : [...state.look.extras, id] } };
  }
  if (state.look[group] === id) return state;
  return { ...state, look: { ...state.look, [group]: id } };
}

/** The look with one item tried on, for showing a locked item before it is unlocked. */
export function previewLook(look: CompanionLook, id: string, group: CompanionGroup): CompanionLook {
  if (group === "extra") return look.extras.includes(id) ? look : { ...look, extras: [...look.extras, id] };
  return { ...look, [group]: id };
}

export function renameCompanion(state: CompanionState, name: string): CompanionState {
  return { ...state, name: name.slice(0, NAME_LIMIT) };
}

/** How far along a goal is, from 0 to 1, and what is left in words or whole minutes. */
export function goalProgress(goal: CompanionGoal) {
  const limit = goal.kind === "words" ? goal.target : goal.target * 60_000;
  const left = Math.max(0, limit - goal.progress);
  return {
    fraction: limit > 0 ? Math.min(1, goal.progress / limit) : 0,
    left: goal.kind === "words" ? left : Math.ceil(left / 60_000),
    done: goal.kind === "words" ? goal.progress : Math.floor(goal.progress / 60_000),
  };
}
