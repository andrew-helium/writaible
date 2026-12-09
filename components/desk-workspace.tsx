"use client";

import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { GripVertical, X } from "lucide-react";
import {
  MAX_COLUMNS,
  defaultLayout,
  moveCard,
  normalizeLayout,
  resizeColumns,
  setCardHeight,
  type CardId,
  type DeskLayout,
  type DropTarget,
} from "@/lib/desk-layout";
import { trackPointer as track } from "@/lib/pointer";

const STORE_KEY = "writable-desk-layout-v1";
const STORE_EVENT = "writable-desk-layout";
const SERVER_LAYOUT = defaultLayout(true);
const MIN_COLUMN_PX = 180;
const EDGE_ZONE = 26;

let cache: { raw: string | null; layout: DeskLayout } | null = null;
let fallback: DeskLayout | null = null;

function subscribe(callback: () => void) {
  window.addEventListener(STORE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(STORE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function readLayout() {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORE_KEY);
  } catch {
    raw = null;
  }
  if (cache && cache.raw === raw) return cache.layout;
  fallback ??= defaultLayout(window.innerWidth >= 1280);
  let parsed: unknown = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }
  cache = { raw, layout: normalizeLayout(parsed, fallback) };
  return cache.layout;
}

function writeLayout(layout: DeskLayout | null) {
  try {
    if (layout) window.localStorage.setItem(STORE_KEY, JSON.stringify(layout));
    else window.localStorage.removeItem(STORE_KEY);
  } catch {
    // Without storage the arrangement still holds for this visit.
    cache = { raw: null, layout: layout ?? fallback ?? defaultLayout(true) };
  }
  window.dispatchEvent(new Event(STORE_EVENT));
}

/** The writer's arrangement of workspace cards, saved in this browser and shared by every step. */
export function useDeskLayout() {
  const layout = useSyncExternalStore(subscribe, readLayout, () => SERVER_LAYOUT);
  return { layout, setLayout: writeLayout, resetLayout: () => writeLayout(null) };
}

export interface DeskCardSpec {
  id: CardId;
  title: string;
  closable: boolean;
  body: ReactNode;
}

interface DropMark {
  left: number;
  top: number;
  width: number;
  height: number;
}

function noSubscribe() {
  return () => {};
}

/** Works out where a dragged card would land, and where to draw the line that shows it. */
function findDrop(dock: HTMLElement, card: CardId, x: number, y: number): { target: DropTarget; mark: DropMark } | null {
  const frame = dock.getBoundingClientRect();
  const columns = [...dock.querySelectorAll<HTMLElement>(":scope > [data-col]")].map((node) => ({
    id: node.dataset.col ?? "",
    node,
    rect: node.getBoundingClientRect(),
  }));
  if (columns.length === 0) return null;
  const own = columns.findIndex((column) => column.node.querySelector(`:scope > [data-card="${card}"]`));
  const alone = own >= 0 && columns[own].node.querySelectorAll(":scope > [data-card]").length === 1;
  const last = columns[columns.length - 1];

  // Near the outer edges or over a gap, the card gets a column of its own.
  if (columns.length - (alone ? 1 : 0) < MAX_COLUMNS) {
    let slot = -1;
    let at = 0;
    if (x < columns[0].rect.left + EDGE_ZONE) {
      slot = 0;
      at = columns[0].rect.left;
    } else if (x > last.rect.right - EDGE_ZONE) {
      slot = columns.length;
      at = last.rect.right;
    } else {
      for (let index = 1; index < columns.length; index += 1) {
        const middle = (columns[index - 1].rect.right + columns[index].rect.left) / 2;
        if (Math.abs(x - middle) < EDGE_ZONE / 2) {
          slot = index;
          at = middle;
        }
      }
    }
    if (slot >= 0) {
      if (alone && (slot === own || slot === own + 1)) return null;
      return {
        target: { kind: "column", before: columns[slot]?.id ?? null },
        mark: { left: Math.min(Math.max(at - frame.left - 2, 0), frame.width - 4), top: 0, width: 4, height: frame.height },
      };
    }
  }

  const column =
    columns.find((item) => x >= item.rect.left && x <= item.rect.right) ??
    columns.reduce((best, item) =>
      Math.abs(x - (item.rect.left + item.rect.right) / 2) < Math.abs(x - (best.rect.left + best.rect.right) / 2) ? item : best,
    );
  const nodes = [...column.node.querySelectorAll<HTMLElement>(":scope > [data-card]")];
  const others = nodes.filter((node) => node.dataset.card !== card);
  let before: CardId | null = null;
  let line = column.rect.top;
  for (const node of others) {
    const rect = node.getBoundingClientRect();
    if (y < rect.top + rect.height / 2) {
      before = node.dataset.card as CardId;
      line = rect.top - 8;
      break;
    }
    line = rect.bottom + 8;
  }
  const place = nodes.findIndex((node) => node.dataset.card === card);
  if (place >= 0 && ((nodes[place + 1]?.dataset.card as CardId | undefined) ?? null) === before) return null;
  return {
    target: { kind: "card", columnId: column.id, before },
    mark: {
      left: column.rect.left - frame.left,
      top: Math.min(Math.max(line - frame.top - 2, 0), frame.height - 4),
      width: column.rect.width,
      height: 4,
    },
  };
}

/** The place a card's content is shown. The content itself lives in `host`, so moving a card keeps its state. */
function Slot({ host, className, style, sized }: { host: HTMLElement; className: string; style?: CSSProperties; sized: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element && host.parentNode !== element) element.appendChild(host);
  });
  return <div ref={ref} className={className} style={style} data-sized={sized ? "true" : undefined} />;
}

/**
 * The workspace as cards in columns. Cards stack inside a column and columns sit side by side,
 * so cards never overlap. A card is dragged by its tab, resized by its edges and corners, and
 * closed with the X on its tab.
 */
export function DeskWorkspace({
  cards,
  layout,
  onLayout,
  onClose,
}: {
  cards: DeskCardSpec[];
  layout: DeskLayout;
  onLayout: (layout: DeskLayout) => void;
  onClose: (card: CardId) => void;
}) {
  const dock = useRef<HTMLDivElement>(null);
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  // Each card's content is rendered into an element of its own, made the first time the card is seen.
  const [hosts] = useState(() => new Map<CardId, HTMLElement>());
  const hostFor = (id: CardId) => {
    let host = hosts.get(id);
    if (!host) {
      host = document.createElement("div");
      host.className = "dock-host";
      hosts.set(id, host);
    }
    return host;
  };
  // While a handle is being dragged the layout changes on every move, and is saved once at the end.
  const [live, setLive] = useState<DeskLayout | null>(null);
  const [drag, setDrag] = useState<{ card: CardId; x: number; y: number; mark: DropMark | null } | null>(null);

  const shown = live ?? layout;
  const specs = new Map(cards.map((card) => [card.id, card]));
  const columns = shown.columns
    .map((column) => ({ ...column, cards: column.cards.filter((id) => specs.has(id) && !shown.hidden.includes(id)) }))
    .filter((column) => column.cards.length > 0);

  function startResize(event: ReactPointerEvent, cursor: string, edge: { leftId?: string; rightId?: string; card?: CardId }) {
    const element = dock.current;
    if (!element || event.button !== 0) return;
    const widthOf = (id: string | undefined) =>
      id ? (element.querySelector<HTMLElement>(`:scope > [data-col="${id}"]`)?.getBoundingClientRect().width ?? 0) : 0;
    const leftPx = widthOf(edge.leftId);
    const rightPx = widthOf(edge.rightId);
    const body = edge.card ? element.querySelector<HTMLElement>(`[data-card="${edge.card}"] > .dock-body`) : null;
    const startHeight = body?.getBoundingClientRect().height ?? 0;
    const base = layout;
    let latest = base;
    track(
      event,
      cursor,
      (dx, dy) => {
        let next = base;
        if (edge.leftId && edge.rightId) next = resizeColumns(next, edge.leftId, edge.rightId, leftPx, rightPx, dx, MIN_COLUMN_PX);
        if (edge.card && body) next = setCardHeight(next, edge.card, startHeight + dy);
        latest = next;
        setLive(next);
      },
      () => {
        setLive(null);
        if (latest !== base) onLayout(latest);
      },
    );
  }

  function startDrag(event: ReactPointerEvent, card: CardId) {
    const element = dock.current;
    if (!element || event.button !== 0) return;
    let moving = false;
    let target: DropTarget | null = null;
    track(
      event,
      "grabbing",
      (dx, dy, at) => {
        if (!moving && Math.hypot(dx, dy) < 6) return;
        moving = true;
        const drop = findDrop(element, card, at.clientX, at.clientY);
        target = drop?.target ?? null;
        setDrag({ card, x: at.clientX, y: at.clientY, mark: drop?.mark ?? null });
      },
      () => {
        setDrag(null);
        if (moving && target) onLayout(moveCard(layout, card, target));
      },
    );
  }

  function refocus(selector: string) {
    window.requestAnimationFrame(() => dock.current?.querySelector<HTMLElement>(selector)?.focus());
  }

  function moveWithKeys(event: KeyboardEvent, card: CardId) {
    const at = columns.findIndex((column) => column.cards.includes(card));
    if (at < 0) return;
    const column = columns[at];
    const place = column.cards.indexOf(card);
    const room = columns.length < MAX_COLUMNS && column.cards.length > 1;
    let target: DropTarget | null = null;
    if (event.key === "ArrowUp" && place > 0) target = { kind: "card", columnId: column.id, before: column.cards[place - 1] };
    else if (event.key === "ArrowDown" && place < column.cards.length - 1) {
      target = { kind: "card", columnId: column.id, before: column.cards[place + 2] ?? null };
    } else if (event.key === "ArrowLeft") {
      if (at > 0) target = { kind: "card", columnId: columns[at - 1].id, before: null };
      else if (room) target = { kind: "column", before: column.id };
    } else if (event.key === "ArrowRight") {
      if (at < columns.length - 1) target = { kind: "card", columnId: columns[at + 1].id, before: null };
      else if (room) target = { kind: "column", before: null };
    }
    if (!target) return;
    event.preventDefault();
    onLayout(moveCard(layout, card, target));
    refocus(`[data-card="${card}"] .dock-grip`);
  }

  function widenWithKeys(event: KeyboardEvent, leftId: string, rightId: string) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const element = dock.current;
    if (!element) return;
    event.preventDefault();
    const widthOf = (id: string) => element.querySelector<HTMLElement>(`:scope > [data-col="${id}"]`)?.getBoundingClientRect().width ?? 0;
    const step = event.key === "ArrowLeft" ? -24 : 24;
    onLayout(resizeColumns(layout, leftId, rightId, widthOf(leftId), widthOf(rightId), step, MIN_COLUMN_PX));
  }

  function heightWithKeys(event: KeyboardEvent<HTMLElement>, card: CardId) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown" && event.key !== "Enter") return;
    event.preventDefault();
    if (event.key === "Enter") {
      onLayout(setCardHeight(layout, card, null));
      return;
    }
    const body = event.currentTarget.parentElement?.querySelector<HTMLElement>(":scope > .dock-body");
    const height = body?.getBoundingClientRect().height ?? 0;
    onLayout(setCardHeight(layout, card, height + (event.key === "ArrowUp" ? -24 : 24)));
  }

  return (
    <>
      <div className="dock" ref={dock} data-dragging={drag ? "true" : undefined}>
        {columns.map((column, index) => {
          const left = columns[index - 1];
          const right = columns[index + 1];
          return (
            <Fragment key={column.id}>
              {left ? (
                <div
                  className="dock-gutter"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize the columns on either side. Use the left and right arrow keys."
                  tabIndex={0}
                  onPointerDown={(event) => startResize(event, "col-resize", { leftId: left.id, rightId: column.id })}
                  onKeyDown={(event) => widenWithKeys(event, left.id, column.id)}
                />
              ) : null}
              <div className="dock-col" data-col={column.id} style={{ flex: `${column.weight} 1 0px` }}>
                {column.cards.map((id) => {
                  const spec = specs.get(id);
                  if (!spec) return null;
                  const height = shown.heights[id];
                  const host = mounted ? hostFor(id) : null;
                  const bodyClass = id === "paper" ? "dock-body paper-sheet" : "dock-body side-panel";
                  const style = height ? { height } : undefined;
                  return (
                    <section
                      key={id}
                      className="dock-card"
                      data-card={id}
                      data-dragging={drag?.card === id ? "true" : undefined}
                      aria-label={spec.title}
                    >
                      <div className="dock-tab">
                        <button
                          type="button"
                          className="dock-grip"
                          aria-label={`Move ${spec.title}. Drag it, or use the arrow keys.`}
                          title="Drag to move"
                          onPointerDown={(event) => startDrag(event, id)}
                          onKeyDown={(event) => moveWithKeys(event, id)}
                        >
                          <GripVertical aria-hidden="true" />
                          <span>{spec.title}</span>
                        </button>
                        {spec.closable ? (
                          <button type="button" className="dock-close" aria-label={`Close ${spec.title}`} title="Close" onClick={() => onClose(id)}>
                            <X aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                      {host ? (
                        <Slot host={host} className={bodyClass} style={style} sized={Boolean(height)} />
                      ) : (
                        <div className={bodyClass} style={style} data-sized={height ? "true" : undefined}>
                          {spec.body}
                        </div>
                      )}
                      {left ? (
                        <div
                          className="dock-edge is-left"
                          aria-hidden="true"
                          onPointerDown={(event) => startResize(event, "ew-resize", { leftId: left.id, rightId: column.id })}
                        />
                      ) : null}
                      {right ? (
                        <div
                          className="dock-edge is-right"
                          aria-hidden="true"
                          onPointerDown={(event) => startResize(event, "ew-resize", { leftId: column.id, rightId: right.id })}
                        />
                      ) : null}
                      <div
                        className="dock-edge is-bottom"
                        role="separator"
                        aria-orientation="horizontal"
                        aria-label={`Resize the height of ${spec.title}. Use the up and down arrow keys, or Enter to fit the content.`}
                        title="Drag to resize. Double-click to fit the content."
                        tabIndex={0}
                        onPointerDown={(event) => startResize(event, "ns-resize", { card: id })}
                        onDoubleClick={() => onLayout(setCardHeight(layout, id, null))}
                        onKeyDown={(event) => heightWithKeys(event, id)}
                      />
                      {left ? (
                        <div
                          className="dock-corner is-left"
                          aria-hidden="true"
                          onPointerDown={(event) => startResize(event, "nesw-resize", { leftId: left.id, rightId: column.id, card: id })}
                        />
                      ) : null}
                      {right ? (
                        <div
                          className="dock-corner is-right"
                          aria-hidden="true"
                          onPointerDown={(event) => startResize(event, "nwse-resize", { leftId: column.id, rightId: right.id, card: id })}
                        />
                      ) : null}
                    </section>
                  );
                })}
              </div>
            </Fragment>
          );
        })}
        {drag?.mark ? <div className="dock-drop" style={drag.mark} /> : null}
      </div>
      {drag ? (
        <div className="dock-ghost" style={{ left: drag.x, top: drag.y }}>
          {specs.get(drag.card)?.title}
        </div>
      ) : null}
      {mounted ? cards.map((card) => createPortal(card.body, hostFor(card.id), card.id)) : null}
    </>
  );
}
