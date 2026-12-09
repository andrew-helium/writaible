/** The cards every step has. Reference cards are added by the writer and are named `refer:<id>`. */
export const FIXED_CARDS = ["paper", "shelf", "tutor"] as const;

/** A card that is not out until the writer adds it. It is in no column until then. */
export const COMPANION_CARD = "companion";

export type CardId = string;

/** A column of the workspace. Cards in a column stack, and columns sit side by side, so cards never overlap. */
export interface DeskColumn {
  id: string;
  /** Share of the workspace width, relative to the other columns. */
  weight: number;
  cards: CardId[];
}

/** A reference card the writer opened, and the page it shows. */
export interface DeskReference {
  id: string;
  /** What it shows: a step, or `section:<id>` for one draft section. */
  token: string;
}

export interface DeskLayout {
  columns: DeskColumn[];
  /** A height in pixels the writer set by dragging. Cards without one are as tall as their content. */
  heights: Record<CardId, number>;
  /** Closed cards that can be opened again: the tutor, and the sources or citations shelf. */
  hidden: CardId[];
  refs: DeskReference[];
}

export type DropTarget =
  /** Into an existing column, above the named card, or at the bottom when `before` is null. */
  | { kind: "card"; columnId: string; before: CardId | null }
  /** Into a new column, left of the named column, or at the far right when `before` is null. */
  | { kind: "column"; before: string | null };

export const MAX_COLUMNS = 6;
export const MIN_CARD_HEIGHT = 140;
export const MAX_CARD_HEIGHT = 2400;
export const REFERENCE_LIMIT = 6;

export function referenceCard(id: string): CardId {
  return `refer:${id}`;
}

/** The reference id inside a card id, or null when the card is not a reference. */
export function referenceId(card: CardId) {
  return card.startsWith("refer:") ? card.slice("refer:".length) : null;
}

/** The reference card every fresh layout starts with. */
export const FIRST_REFERENCE = "first";

/**
 * The arrangement a writer starts with, and the one "Reset layout" goes back to: the page, and
 * beside it one reference card. The card has no page chosen, so on each step it shows the earliest
 * other page of the project. The sources or citations shelf sits above it on the two steps that
 * have one. The tutor is closed until the writer adds it.
 */
export function defaultLayout(roomy: boolean): DeskLayout {
  return {
    columns: [
      { id: "col-1", weight: roomy ? 64 : 62, cards: ["paper"] },
      { id: "col-2", weight: roomy ? 36 : 38, cards: ["shelf", referenceCard(FIRST_REFERENCE), "tutor"] },
    ],
    heights: {},
    hidden: ["tutor"],
    refs: [{ id: FIRST_REFERENCE, token: "" }],
  };
}

/** Repairs a saved layout so every card appears exactly once. Falls back when it cannot be read. */
export function normalizeLayout(raw: unknown, fallback: DeskLayout): DeskLayout {
  if (!raw || typeof raw !== "object") return fallback;
  const data = raw as { columns?: unknown; heights?: unknown; hidden?: unknown; refs?: unknown };
  if (!Array.isArray(data.columns)) return fallback;
  const savedHidden: unknown[] = Array.isArray(data.hidden) ? data.hidden : [];

  const refs: DeskReference[] = [];
  if (Array.isArray(data.refs)) {
    for (const item of data.refs) {
      if (!item || typeof item !== "object" || refs.length >= REFERENCE_LIMIT) continue;
      const ref = item as { id?: unknown; token?: unknown };
      if (typeof ref.id !== "string" || !/^[\w-]{1,40}$/.test(ref.id) || refs.some((other) => other.id === ref.id)) continue;
      refs.push({ id: ref.id, token: typeof ref.token === "string" ? ref.token.slice(0, 120) : "" });
    }
  } else if (!savedHidden.includes("refer")) {
    // Layouts saved when there was a single Reference card keep it, if it was open.
    const open = data.columns.some(
      (item) => item && typeof item === "object" && Array.isArray((item as { cards?: unknown }).cards) && (item as { cards: unknown[] }).cards.includes("refer"),
    );
    if (open) refs.push({ id: FIRST_REFERENCE, token: "" });
  }
  const rename = (card: unknown) => (card === "refer" ? referenceCard(FIRST_REFERENCE) : card);
  const known = new Set<CardId>([...FIXED_CARDS, COMPANION_CARD, ...refs.map((ref) => referenceCard(ref.id))]);

  const seen = new Set<CardId>();
  const ids = new Set<string>();
  const columns: DeskColumn[] = [];
  for (const item of data.columns.slice(0, MAX_COLUMNS)) {
    if (!item || typeof item !== "object") continue;
    const column = item as { id?: unknown; weight?: unknown; cards?: unknown };
    const cards = (Array.isArray(column.cards) ? column.cards : []).map(rename).filter((card): card is CardId => {
      if (typeof card !== "string" || !known.has(card) || seen.has(card)) return false;
      seen.add(card);
      return true;
    });
    if (cards.length === 0) continue;
    let id = typeof column.id === "string" && column.id && !ids.has(column.id) ? column.id : "";
    for (let n = 1; !id; n += 1) if (!ids.has(`col-${n}`)) id = `col-${n}`;
    ids.add(id);
    const weight = typeof column.weight === "number" && Number.isFinite(column.weight) && column.weight > 0 ? column.weight : 30;
    columns.push({ id, weight, cards });
  }
  if (columns.length === 0) return fallback;
  for (const card of known) if (!seen.has(card) && card !== COMPANION_CARD) columns[columns.length - 1].cards.push(card);
  const heights: DeskLayout["heights"] = {};
  if (data.heights && typeof data.heights === "object") {
    for (const [key, value] of Object.entries(data.heights as Record<string, unknown>)) {
      const card = rename(key) as string;
      if (known.has(card) && typeof value === "number" && Number.isFinite(value)) {
        heights[card] = Math.min(MAX_CARD_HEIGHT, Math.max(MIN_CARD_HEIGHT, Math.round(value)));
      }
    }
  }
  const hidden = savedHidden.filter(
    (card, index, all): card is CardId =>
      (card === "shelf" || card === "tutor" || card === COMPANION_CARD) && all.indexOf(card) === index,
  );
  return { columns, heights, hidden, refs };
}

/** Opens another reference card at the bottom of the last column. Returns the same layout at the limit. */
export function addReference(layout: DeskLayout, id: string, token: string): DeskLayout {
  if (layout.refs.length >= REFERENCE_LIMIT || layout.refs.some((ref) => ref.id === id) || layout.columns.length === 0) return layout;
  const last = layout.columns.length - 1;
  return {
    ...layout,
    refs: [...layout.refs, { id, token }],
    columns: layout.columns.map((column, index) => (index === last ? { ...column, cards: [...column.cards, referenceCard(id)] } : column)),
  };
}

/** Closes a reference card for good. Columns left empty are removed. */
export function removeReference(layout: DeskLayout, id: string): DeskLayout {
  if (!layout.refs.some((ref) => ref.id === id)) return layout;
  const card = referenceCard(id);
  const heights = { ...layout.heights };
  delete heights[card];
  return {
    ...layout,
    heights,
    refs: layout.refs.filter((ref) => ref.id !== id),
    columns: layout.columns
      .map((column) => ({ ...column, cards: column.cards.filter((item) => item !== card) }))
      .filter((column) => column.cards.length > 0),
  };
}

/** Changes what a reference card shows. */
export function setReferenceToken(layout: DeskLayout, id: string, token: string): DeskLayout {
  return { ...layout, refs: layout.refs.map((ref) => (ref.id === id ? { ...ref, token } : ref)) };
}

/** Moves a card to a new place. Columns left empty are removed. */
export function moveCard(layout: DeskLayout, card: CardId, target: DropTarget): DeskLayout {
  if (target.kind === "card" && target.before === card) return layout;
  let columns = layout.columns.map((column) => ({ ...column, cards: column.cards.filter((item) => item !== card) }));
  if (target.kind === "card") {
    const column = columns.find((item) => item.id === target.columnId);
    if (!column) return layout;
    const at = target.before === null ? -1 : column.cards.indexOf(target.before);
    if (at < 0) column.cards.push(card);
    else column.cards.splice(at, 0, card);
  } else {
    const kept = columns.filter((column) => column.cards.length > 0);
    if (kept.length >= MAX_COLUMNS) return layout;
    let id = "";
    for (let n = 1; !id; n += 1) if (!columns.some((column) => column.id === `col-${n}`)) id = `col-${n}`;
    const weight = kept.reduce((sum, column) => sum + column.weight, 0) / Math.max(kept.length, 1) || 30;
    const at = target.before === null ? -1 : columns.findIndex((column) => column.id === target.before);
    const added: DeskColumn = { id, weight, cards: [card] };
    if (at < 0) columns.push(added);
    else columns.splice(at, 0, added);
  }
  columns = columns.filter((column) => column.cards.length > 0);
  return { ...layout, columns };
}

/** Moves the edge between two neighboring columns by `delta` pixels, keeping both at least `min` wide. */
export function resizeColumns(
  layout: DeskLayout,
  leftId: string,
  rightId: string,
  leftPx: number,
  rightPx: number,
  delta: number,
  min: number,
): DeskLayout {
  const left = layout.columns.find((column) => column.id === leftId);
  const right = layout.columns.find((column) => column.id === rightId);
  const total = leftPx + rightPx;
  if (!left || !right || total <= 0) return layout;
  const floor = Math.min(min, total / 2);
  const nextLeft = Math.min(total - floor, Math.max(floor, leftPx + delta));
  const weight = left.weight + right.weight;
  const leftWeight = (weight * nextLeft) / total;
  return {
    ...layout,
    columns: layout.columns.map((column) =>
      column.id === leftId
        ? { ...column, weight: leftWeight }
        : column.id === rightId
          ? { ...column, weight: weight - leftWeight }
          : column,
    ),
  };
}

/** Sets a card's height, or clears it with null so the card fits its content again. */
export function setCardHeight(layout: DeskLayout, card: CardId, px: number | null): DeskLayout {
  const heights = { ...layout.heights };
  if (px === null) delete heights[card];
  else heights[card] = Math.min(MAX_CARD_HEIGHT, Math.max(MIN_CARD_HEIGHT, Math.round(px)));
  return { ...layout, heights };
}

/** Whether a card is out on the workspace: in a column and not closed. */
export function isCardShown(layout: DeskLayout, card: CardId) {
  return !layout.hidden.includes(card) && layout.columns.some((column) => column.cards.includes(card));
}

/**
 * Closes or reopens the tutor, the shelf, or the writing companion. The companion is put at the
 * bottom of the last column the first time it is opened. Reference cards are removed with
 * removeReference instead.
 */
export function showCard(layout: DeskLayout, card: CardId, show: boolean): DeskLayout {
  if (card !== "shelf" && card !== "tutor" && card !== COMPANION_CARD) return layout;
  const hidden = layout.hidden.filter((item) => item !== card);
  if (!show) hidden.push(card);
  const placed = layout.columns.some((column) => column.cards.includes(card));
  if (!show || placed || layout.columns.length === 0) return { ...layout, hidden };
  const last = layout.columns.length - 1;
  return {
    ...layout,
    hidden,
    columns: layout.columns.map((column, index) => (index === last ? { ...column, cards: [...column.cards, card] } : column)),
  };
}
