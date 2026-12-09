import type { MindLink, MindNode } from "@/lib/types";

/** The size of an idea card on the map, in pixels. */
export const MIND_NODE_W = 184;
export const MIND_NODE_H = 132;
export const MIND_LINK_LIMIT = 200;

export interface MindConnection {
  key: string;
  /** A branch comes from "Add a connected idea". A link is one the writer drew with Connect. */
  kind: "branch" | "link";
  from: MindNode;
  to: MindNode;
}

function samePair(a: string, b: string, c: string, d: string) {
  return (a === c && b === d) || (a === d && b === c);
}

/** Every line on the map: each idea to the idea it branched from, then the connections the writer drew. */
export function mindConnections(nodes: MindNode[], links: MindLink[]): MindConnection[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const found: MindConnection[] = [];
  for (const node of nodes) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent && parent.id !== node.id) found.push({ key: `branch:${node.id}`, kind: "branch", from: parent, to: node });
  }
  for (const link of links) {
    const from = byId.get(link.from);
    const to = byId.get(link.to);
    if (from && to) found.push({ key: `link:${link.id}`, kind: "link", from, to });
  }
  return found;
}

/** Whether two ideas already have a line between them, in either direction. */
export function areConnected(nodes: MindNode[], links: MindLink[], a: string, b: string) {
  return mindConnections(nodes, links).some((item) => samePair(item.from.id, item.to.id, a, b));
}

/** Connects two ideas. Returns the same list when they are the same idea, missing, or already connected. */
export function connectIdeas(nodes: MindNode[], links: MindLink[], from: string, to: string, id: string): MindLink[] {
  if (from === to || links.length >= MIND_LINK_LIMIT) return links;
  if (!nodes.some((node) => node.id === from) || !nodes.some((node) => node.id === to)) return links;
  if (areConnected(nodes, links, from, to)) return links;
  return [...links, { id, from, to }];
}

/** Drops links that point at ideas that are gone, links from an idea to itself, and repeats. */
export function cleanLinks(nodes: MindNode[], links: MindLink[]): MindLink[] {
  let kept: MindLink[] = [];
  const ids = new Set<string>();
  for (const link of links) {
    if (!link.id || ids.has(link.id)) continue;
    const next = connectIdeas(nodes, kept, link.from, link.to, link.id);
    if (next !== kept) ids.add(link.id);
    kept = next;
  }
  return kept;
}

/** Removes an idea. Ideas that branched from it move up to its own parent, and its drawn links go. */
export function removeIdea(nodes: MindNode[], links: MindLink[], id: string) {
  const gone = nodes.find((node) => node.id === id);
  if (!gone) return { nodes, links };
  const left = nodes
    .filter((node) => node.id !== id)
    .map((node) => (node.parentId === id ? { ...node, parentId: gone.parentId } : node));
  return { nodes: left, links: cleanLinks(left, links.filter((link) => link.from !== id && link.to !== id)) };
}

/** Removes one line from the map, whichever kind it is. */
export function removeConnection(nodes: MindNode[], links: MindLink[], key: string) {
  if (key.startsWith("branch:")) {
    const id = key.slice("branch:".length);
    return { nodes: nodes.map((node) => (node.id === id ? { ...node, parentId: null } : node)), links };
  }
  const id = key.slice("link:".length);
  return { nodes, links: links.filter((link) => link.id !== id) };
}

/** Breaks text into lines no wider than `width`, using `measure` for the width of a piece of text. */
export function wrapText(text: string, width: number, measure: (piece: string) => number) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      let rest = word;
      // A word wider than the card is cut into pieces that fit.
      while (measure(rest) > width && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && measure(rest.slice(0, cut)) > width) cut -= 1;
        if (line) {
          lines.push(line);
          line = "";
        }
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      const joined = line ? `${line} ${rest}` : rest;
      if (line && measure(joined) > width) {
        lines.push(line);
        line = rest;
      } else {
        line = joined;
      }
    }
    lines.push(line);
  }
  while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
  return lines;
}

export const PICTURE_PAD = 24;
export const PICTURE_CARD_PAD = 12;
export const PICTURE_LINE_HEIGHT = 20;

export interface MapPicture {
  width: number;
  height: number;
  cards: { x: number; y: number; width: number; height: number; lines: string[] }[];
  lines: { x1: number; y1: number; x2: number; y2: number }[];
}

/**
 * Lays the map out as a picture: only ideas with words in them, moved so the picture starts at the
 * top left, each card as tall as its text needs.
 */
export function layoutPicture(nodes: MindNode[], links: MindLink[], measure: (piece: string) => number): MapPicture | null {
  const written = nodes.filter((node) => node.text.trim());
  if (written.length === 0) return null;
  const left = Math.min(...written.map((node) => node.x));
  const top = Math.min(...written.map((node) => node.y));
  const cards = new Map(
    written.map((node) => {
      const lines = wrapText(node.text.trim(), MIND_NODE_W - PICTURE_CARD_PAD * 2, measure);
      const height = Math.max(56, lines.length * PICTURE_LINE_HEIGHT + PICTURE_CARD_PAD * 2);
      return [node.id, { x: node.x - left + PICTURE_PAD, y: node.y - top + PICTURE_PAD, width: MIND_NODE_W, height, lines }] as const;
    }),
  );
  const lines = mindConnections(written, links).map((item) => {
    const from = cards.get(item.from.id)!;
    const to = cards.get(item.to.id)!;
    return {
      x1: from.x + from.width / 2,
      y1: from.y + from.height / 2,
      x2: to.x + to.width / 2,
      y2: to.y + to.height / 2,
    };
  });
  const all = [...cards.values()];
  return {
    width: Math.ceil(Math.max(...all.map((card) => card.x + card.width)) + PICTURE_PAD),
    height: Math.ceil(Math.max(...all.map((card) => card.y + card.height)) + PICTURE_PAD),
    cards: all,
    lines,
  };
}
