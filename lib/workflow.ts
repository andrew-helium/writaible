import { STEPS, type OutlineSection, type StepKey, type WorkflowCard, type WorkflowLoop } from "@/lib/types";

export const WORKFLOW_LIMIT = 20;
export const WORKFLOW_NOTE_LIMIT = 160;
export const LOOP_TIMES_LIMIT = 20;

export function defaultWorkflow(): WorkflowCard[] {
  return STEPS.map((step) => ({ id: `step_${step}`, step, note: "" }));
}

export function workflowCards(workflow: WorkflowCard[] | null) {
  if (!workflow || workflow.length === 0) return defaultWorkflow();
  return workflow.slice(0, WORKFLOW_LIMIT);
}

export function addWorkflowCard(cards: WorkflowCard[], step: StepKey, id: string) {
  if (cards.length >= WORKFLOW_LIMIT) return cards;
  return [...cards, { id, step, note: "" }];
}

export function uniqueStepOrder(cards: WorkflowCard[]) {
  const order: StepKey[] = [];
  for (const card of cards) {
    if (!order.includes(card.step)) order.push(card.step);
  }
  return order;
}

export function loopBounds(cards: WorkflowCard[], loop: WorkflowLoop | null) {
  if (!loop) return null;
  const start = cards.findIndex((card) => card.id === loop.startId);
  const end = cards.findIndex((card) => card.id === loop.endId);
  if (start < 0 || end < start) return null;
  return { start, end };
}

export function cleanLoop(cards: WorkflowCard[], loop: WorkflowLoop | null): WorkflowLoop | null {
  if (!loop) return null;
  let start = cards.findIndex((card) => card.id === loop.startId);
  let end = cards.findIndex((card) => card.id === loop.endId);
  if (start < 0 || end < 0) return null;
  if (end < start) {
    const swap = start;
    start = end;
    end = swap;
  }
  const times =
    loop.times === null
      ? null
      : Math.min(LOOP_TIMES_LIMIT, Math.max(1, Math.trunc(loop.times)));
  return { startId: cards[start].id, endId: cards[end].id, times };
}

export function sectionToken(id: string) {
  return `section:${id}`;
}

export function isStepToken(token: string): token is StepKey {
  return (STEPS as readonly string[]).includes(token);
}

export function orderedSteps(order: string[] | null) {
  const steps = (order ?? [...STEPS]).filter(isStepToken);
  for (const step of STEPS) {
    if (!steps.includes(step)) steps.push(step);
  }
  return steps;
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

export function moveCard(cards: WorkflowCard[], id: string, direction: -1 | 1) {
  const index = cards.findIndex((card) => card.id === id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= cards.length) return cards;
  const copy = cards.slice();
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  return copy;
}

export function moveCardTo(cards: WorkflowCard[], id: string, toIndex: number) {
  const from = cards.findIndex((card) => card.id === id);
  if (from < 0 || toIndex < 0 || toIndex >= cards.length || from === toIndex) return cards;
  const copy = cards.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(toIndex, 0, item);
  return copy;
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

export function moveTokenTo(order: string[], token: string, toIndex: number) {
  const from = order.indexOf(token);
  if (from < 0 || toIndex < 0 || toIndex >= order.length || from === toIndex) return order;
  const copy = order.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(toIndex, 0, item);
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
