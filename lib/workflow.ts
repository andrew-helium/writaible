import { STEPS, type OutlineSection } from "@/lib/types";

export function sectionToken(id: string) {
  return `section:${id}`;
}

export function isStepToken(token: string) {
  return (STEPS as readonly string[]).includes(token);
}

export function suggestedTokens(sections: OutlineSection[]) {
  return [
    "brainstorm",
    "research",
    "outline",
    "draft",
    ...sections.map((section) => sectionToken(section.id)),
    "revise",
    "format",
  ];
}

export function reconcileOrder(order: string[] | null, sections: OutlineSection[]) {
  if (!order) return null;
  const ids = new Set(sections.map((section) => section.id));
  const kept = order.filter((token) => {
    if (token.startsWith("section:")) return ids.has(token.slice("section:".length));
    return isStepToken(token);
  });
  const present = new Set(kept);
  for (const step of STEPS) {
    if (!present.has(step)) kept.push(step);
  }
  for (const section of sections) {
    const token = sectionToken(section.id);
    if (present.has(token) || kept.includes(token)) continue;
    const draftAt = kept.indexOf("draft");
    let at = draftAt >= 0 ? draftAt + 1 : kept.length;
    while (at < kept.length && kept[at].startsWith("section:")) at += 1;
    kept.splice(at, 0, token);
  }
  return kept;
}

export function moveToken(order: string[], token: string, direction: -1 | 1) {
  const index = order.indexOf(token);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= order.length) return order;
  const copy = order.slice();
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  return copy;
}

export function moveSection(sections: OutlineSection[], id: string, direction: -1 | 1) {
  const index = sections.findIndex((section) => section.id === id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= sections.length) return sections;
  const copy = sections.slice();
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  return copy;
}
