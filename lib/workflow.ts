import { STEPS, type OutlineSection, type StepKey, type WorkflowCard, type WorkflowRepeat } from "@/lib/types";

export const WORKFLOW_LIMIT = 20;
export const WORKFLOW_NOTE_LIMIT = 160;
export const SECTION_NOTE_LIMIT = 400;
export const REPEAT_TIMES_LIMIT = 20;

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

export function repeatBounds(cards: WorkflowCard[], repeat: WorkflowRepeat) {
  const start = cards.findIndex((card) => card.id === repeat.startId);
  const end = cards.findIndex((card) => card.id === repeat.endId);
  if (start < 0 || end < start) return null;
  return { start, end };
}

/**
 * Repairs a list of repeats so each one sits on steps that exist and no step is in two repeats.
 * When two repeats would share a step, the shorter one keeps its steps and the longer one is cut back.
 */
export function cleanRepeats(cards: WorkflowCard[], repeats: WorkflowRepeat[]): WorkflowRepeat[] {
  const ids = new Set<string>();
  const spans: { repeat: WorkflowRepeat; start: number; end: number }[] = [];
  for (const repeat of repeats) {
    if (!repeat.id || ids.has(repeat.id)) continue;
    let start = cards.findIndex((card) => card.id === repeat.startId);
    let end = cards.findIndex((card) => card.id === repeat.endId);
    if (start < 0 || end < 0) continue;
    if (end < start) [start, end] = [end, start];
    ids.add(repeat.id);
    spans.push({ repeat, start, end });
  }
  const taken = cards.map(() => false);
  const kept: { repeat: WorkflowRepeat; start: number }[] = [];
  for (const span of [...spans].sort((a, b) => a.end - a.start - (b.end - b.start))) {
    let start = span.start;
    while (start <= span.end && taken[start]) start += 1;
    if (start > span.end) continue;
    let end = start;
    while (end < span.end && !taken[end + 1]) end += 1;
    for (let index = start; index <= end; index += 1) taken[index] = true;
    const { repeat } = span;
    kept.push({
      start,
      repeat: {
        id: repeat.id,
        startId: cards[start].id,
        endId: cards[end].id,
        times: repeat.times === null ? null : Math.min(REPEAT_TIMES_LIMIT, Math.max(1, Math.trunc(repeat.times) || 1)),
        pass: Math.min(100, Math.max(0, Math.trunc(repeat.pass) || 0)),
        open: repeat.open !== false,
      },
    });
  }
  return kept.sort((a, b) => a.start - b.start).map((item) => item.repeat);
}

/** Starts a repeat's count over when its steps or its number of times changed. */
export function settleRepeats(previous: WorkflowRepeat[], next: WorkflowRepeat[]): WorkflowRepeat[] {
  return next.map((repeat) => {
    const before = previous.find((item) => item.id === repeat.id);
    const same = before && before.startId === repeat.startId && before.endId === repeat.endId && before.times === repeat.times;
    return same ? repeat : { ...repeat, pass: 0, open: true };
  });
}

/** For each step, the number of the repeat it belongs to, counting from 1, or 0 when it is in none. */
export function repeatMarks(cards: WorkflowCard[], repeats: WorkflowRepeat[]) {
  const marks = cards.map(() => 0);
  repeats.forEach((repeat, at) => {
    const bounds = repeatBounds(cards, repeat);
    if (!bounds) return;
    for (let index = bounds.start; index <= bounds.end; index += 1) marks[index] = at + 1;
  });
  return marks;
}

/** The steps a repeat may start and end on without taking a step from another repeat. */
export function repeatRoom(cards: WorkflowCard[], repeats: WorkflowRepeat[], id: string) {
  const repeat = repeats.find((item) => item.id === id);
  const bounds = repeat ? repeatBounds(cards, repeat) : null;
  if (!repeat || !bounds) return { starts: [] as number[], ends: [] as number[] };
  const marks = repeatMarks(cards, repeats.filter((item) => item.id !== id));
  let low = bounds.start;
  while (low > 0 && marks[low - 1] === 0) low -= 1;
  let high = bounds.end;
  while (high < cards.length - 1 && marks[high + 1] === 0) high += 1;
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
  return { starts: range(low, bounds.end), ends: range(bounds.start, high) };
}

/** Adds a repeat on the first stretch of steps that no repeat uses. Returns null when every step is taken. */
export function addRepeat(cards: WorkflowCard[], repeats: WorkflowRepeat[], id: string): WorkflowRepeat[] | null {
  const marks = repeatMarks(cards, repeats);
  const start = marks.indexOf(0);
  if (start < 0) return null;
  let end = start;
  while (end < cards.length - 1 && marks[end + 1] === 0) end += 1;
  return cleanRepeats(cards, [
    ...repeats,
    { id, startId: cards[start].id, endId: cards[end].id, times: null, pass: 0, open: true },
  ]);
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

/** Moves a section to a place in the list, counting from 0 in the list as it will be afterwards. */
export function moveSectionTo(sections: OutlineSection[], id: string, toIndex: number) {
  const from = sections.findIndex((section) => section.id === id);
  if (from < 0 || toIndex < 0 || toIndex >= sections.length || from === toIndex) return sections;
  const copy = sections.slice();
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
