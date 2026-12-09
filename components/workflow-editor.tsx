"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { GripVertical } from "lucide-react";
import { useProject } from "@/components/project-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { STEP_META, STEPS, type StepKey, type WorkflowCard, type WorkflowRepeat } from "@/lib/types";
import { trackPointer } from "@/lib/pointer";
import { createId } from "@/lib/text";
import {
  REPEAT_TIMES_LIMIT,
  WORKFLOW_LIMIT,
  WORKFLOW_NOTE_LIMIT,
  addRepeat,
  addWorkflowCard,
  cleanRepeats,
  moveCard,
  moveCardTo,
  repeatMarks,
  repeatRoom,
  settleRepeats,
  uniqueStepOrder,
  workflowCards,
} from "@/lib/workflow";

export function WorkflowEditor({ active }: { active: boolean }) {
  const { project, update } = useProject();
  const [customizing, setCustomizing] = useState(false);
  const stepList = useRef<HTMLOListElement>(null);
  // While a step is dragged: which one, and the place in the list it would be dropped before.
  const [drag, setDrag] = useState<{ id: string; slot: number } | null>(null);
  const [moved, setMoved] = useState("");
  const [addKind, setAddKind] = useState<StepKey>("draft");
  const cards = workflowCards(project.workflow);
  const repeats = cleanRepeats(cards, project.workflowRepeats);
  const marks = repeatMarks(cards, repeats);
  const repeatTag = (index: number) => (marks[index] === 0 ? "" : repeats.length > 1 ? `Repeat ${marks[index]}` : "Repeat");
  const customized = project.workflow !== null || repeats.length > 0;

  useEffect(() => {
    if (!active) setCustomizing(false);
  }, [active]);

  function commit(nextCards: WorkflowCard[], nextRepeats: WorkflowRepeat[]) {
    const cleaned = cleanRepeats(nextCards, nextRepeats);
    update((current) => ({
      ...current,
      workflow: nextCards,
      // A repeat whose steps or number of times changed starts its count over.
      workflowRepeats: settleRepeats(cleanRepeats(workflowCards(current.workflow), current.workflowRepeats), cleaned),
      customOrder: uniqueStepOrder(nextCards),
    }));
  }

  function changeRepeat(id: string, patch: Partial<WorkflowRepeat>) {
    commit(cards, repeats.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function startDrag(event: ReactPointerEvent, id: string) {
    const element = stepList.current;
    if (!element || event.button !== 0) return;
    const from = cards.findIndex((card) => card.id === id);
    let slot = from;
    let moving = false;
    trackPointer(
      event,
      "grabbing",
      (dx, dy, at) => {
        if (!moving && Math.hypot(dx, dy) < 5) return;
        moving = true;
        // Near the top or bottom of a long list, the list scrolls so every place can be reached.
        const frame = element.getBoundingClientRect();
        if (at.clientY < frame.top + 48) element.scrollTop -= 14;
        else if (at.clientY > frame.bottom - 48) element.scrollTop += 14;
        const items = [...element.querySelectorAll<HTMLElement>(":scope > li")];
        slot = items.length;
        for (let index = 0; index < items.length; index += 1) {
          const rect = items[index].getBoundingClientRect();
          if (at.clientY < rect.top + rect.height / 2) {
            slot = index;
            break;
          }
        }
        setDrag({ id, slot });
      },
      () => {
        setDrag(null);
        // Dropping just above or just below its own place leaves the step where it was.
        if (!moving || slot === from || slot === from + 1) return;
        const to = slot > from ? slot - 1 : slot;
        commit(moveCardTo(cards, id, to), repeats);
        setMoved(`Moved to place ${to + 1} of ${cards.length}.`);
      },
    );
  }

  function moveWithKeys(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const from = cards.findIndex((card) => card.id === id);
    const to = from + (event.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= cards.length) return;
    commit(moveCard(cards, id, event.key === "ArrowUp" ? -1 : 1), repeats);
    setMoved(`Moved to place ${to + 1} of ${cards.length}.`);
    const handle = event.currentTarget;
    window.requestAnimationFrame(() => {
      handle.focus();
      handle.scrollIntoView({ block: "nearest" });
    });
  }

  function dropMark(index: number) {
    if (!drag) return undefined;
    const from = cards.findIndex((card) => card.id === drag.id);
    if (drag.slot === from || drag.slot === from + 1) return undefined;
    if (drag.slot === index) return "before";
    if (drag.slot === cards.length && index === cards.length - 1) return "after";
    return undefined;
  }

  function label(card: WorkflowCard, index: number) {
    return `${String(index + 1).padStart(2, "0")} ${STEP_META[card.step].label}`;
  }

  function useSuggestedOrder() {
    update((current) => ({
      ...current,
      workflow: null,
      workflowRepeats: [],
      customOrder: null,
    }));
  }

  return (
    <section aria-labelledby="workflow-settings-heading">
      <h2 id="workflow-settings-heading" className="serif text-2xl">
        Workflow
      </h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {customized
          ? "This project uses your order."
          : "Suggested order, following the Purdue OWL stages: brainstorm, outline, draft, revise, then polish."}
        {repeats.length > 1
          ? ` ${repeats.length} stretches of it repeat.`
          : repeats.length === 1
            ? repeats[0].times === null
              ? " The marked steps repeat until you stop."
              : ` The marked steps repeat ${repeats[0].times} ${repeats[0].times === 1 ? "time" : "times"}.`
            : ""}
      </p>
      <ol className="mt-4 grid gap-2">
        {cards.map((card, index) => {
          const meta = STEP_META[card.step];
          return (
            <li key={card.id} className="border-b border-border py-2">
              <div className="flex items-baseline gap-3">
                <span className="kicker w-8">{String(index + 1).padStart(2, "0")}</span>
                <span className="serif text-xl leading-tight">{meta.label}</span>
                {repeatTag(index) ? <span className="kicker">{repeatTag(index)}</span> : null}
              </div>
              {card.note ? <p className="mt-1 pl-11 text-sm leading-6 text-muted-foreground">{card.note}</p> : null}
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" aria-expanded={customizing} onClick={() => setCustomizing(true)}>
          Customize workflow
        </Button>
        {customized ? (
          <button type="button" className="text-sm underline-offset-4 hover:underline" onClick={useSuggestedOrder}>
            Use the suggested order
          </button>
        ) : null}
      </div>
      <Dialog open={customizing} onOpenChange={setCustomizing}>
        <DialogContent forceOverlay className="workflow-dialog sm:max-w-5xl">
          <DialogHeader className="shrink-0 pr-8">
            <DialogTitle className="serif text-3xl leading-tight font-normal">Customize workflow</DialogTitle>
            <DialogDescription>
              Drag a step by its handle to change the order. Add another copy of any step, write a short description, or repeat a stretch of the list.
            </DialogDescription>
          </DialogHeader>
          <div className="workflow-dialog-body">
            <ol ref={stepList} className="workflow-dialog-steps">
              {cards.map((card, index) => {
                const meta = STEP_META[card.step];
                const inRepeat = marks[index] !== 0;
                return (
                  <li
                    key={card.id}
                    className={`workflow-card${drag?.id === card.id ? " is-dragging" : ""}${inRepeat ? " is-repeat" : ""}`}
                    data-drop={dropMark(index)}
                  >
                    <button
                      type="button"
                      className="workflow-handle"
                      aria-label={`Move ${meta.label}, step ${index + 1} of ${cards.length}. Drag it, or use the up and down arrow keys.`}
                      title="Drag to reorder"
                      onPointerDown={(event) => startDrag(event, card.id)}
                      onKeyDown={(event) => moveWithKeys(event, card.id)}
                    >
                      <GripVertical aria-hidden="true" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="kicker">
                            {String(index + 1).padStart(2, "0")}
                            {inRepeat ? ` · ${repeatTag(index)}` : ""}
                          </p>
                          <p className="serif text-xl leading-tight">{meta.label}</p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${meta.label}`}
                            disabled={cards.length === 1}
                            onClick={() => commit(cards.filter((item) => item.id !== card.id), repeats)}
                          >
                            Remove
                          </Button>
                        </div>
                      </div>
                      <label className="mt-2 block text-xs" htmlFor={`step-note-${card.id}`}>
                        Short description
                      </label>
                      <Input
                        id={`step-note-${card.id}`}
                        value={card.note}
                        maxLength={WORKFLOW_NOTE_LIMIT}
                        placeholder="What this pass is for"
                        className="mt-1"
                        onChange={(event) =>
                          commit(
                            cards.map((item) =>
                              item.id === card.id ? { ...item, note: event.target.value.slice(0, WORKFLOW_NOTE_LIMIT) } : item,
                            ),
                            repeats,
                          )
                        }
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="sr-only" role="status">
              {moved}
            </p>
            <div className="workflow-dialog-tools grid content-start gap-4">
              <div className="grid gap-2 rounded-xl border border-border p-3">
                <label className="text-sm font-medium" htmlFor="add-workflow-step">
                  Add a step
                </label>
                <select
                  id="add-workflow-step"
                  className="field-select"
                  value={addKind}
                  onChange={(event) => setAddKind(event.target.value as StepKey)}
                >
                  {STEPS.map((step) => (
                    <option key={step} value={step}>
                      {STEP_META[step].label}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={cards.length >= WORKFLOW_LIMIT}
                    onClick={() => commit(addWorkflowCard(cards, addKind, createId("step")), repeats)}
                  >
                    Add
                  </Button>
                  <p className="text-sm text-muted-foreground">
                    {cards.length} of {WORKFLOW_LIMIT} steps
                  </p>
                </div>
              </div>
              <fieldset className="grid gap-3 rounded-xl border border-border p-3">
                <legend className="px-1 text-sm font-medium">Repeats</legend>
                <p className="text-sm leading-6 text-muted-foreground">
                  Go through a stretch of steps more than once. A step can be in only one repeat.
                </p>
                {repeats.map((repeat, at) => {
                  const room = repeatRoom(cards, repeats, repeat.id);
                  const finished = repeat.times !== null && repeat.pass >= repeat.times;
                  return (
                    <div key={repeat.id} className="grid gap-3 rounded-lg border border-border p-3" role="group" aria-label={`Repeat ${at + 1}`}>
                      <p className="kicker">Repeat {at + 1}</p>
                      <label className="grid gap-1 text-sm" htmlFor={`repeat-start-${repeat.id}`}>
                        From
                        <select
                          id={`repeat-start-${repeat.id}`}
                          className="field-select"
                          value={repeat.startId}
                          onChange={(event) => changeRepeat(repeat.id, { startId: event.target.value })}
                        >
                          {room.starts.map((index) => (
                            <option key={cards[index].id} value={cards[index].id}>
                              {label(cards[index], index)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="grid gap-1 text-sm" htmlFor={`repeat-end-${repeat.id}`}>
                        To
                        <select
                          id={`repeat-end-${repeat.id}`}
                          className="field-select"
                          value={repeat.endId}
                          onChange={(event) => changeRepeat(repeat.id, { endId: event.target.value })}
                        >
                          {room.ends.map((index) => (
                            <option key={cards[index].id} value={cards[index].id}>
                              {label(cards[index], index)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-2 text-sm" htmlFor={`repeat-until-stop-${repeat.id}`}>
                        <input
                          id={`repeat-until-stop-${repeat.id}`}
                          type="checkbox"
                          checked={repeat.times === null}
                          onChange={(event) => changeRepeat(repeat.id, { times: event.target.checked ? null : 2 })}
                        />
                        Stop when I decide
                      </label>
                      {repeat.times === null ? null : (
                        <label className="text-sm" htmlFor={`repeat-times-${repeat.id}`}>
                          Number of repeats
                          <Input
                            id={`repeat-times-${repeat.id}`}
                            type="number"
                            min={1}
                            max={REPEAT_TIMES_LIMIT}
                            value={repeat.times}
                            className="mt-1 max-w-24"
                            onChange={(event) => {
                              const times = Math.trunc(Number(event.target.value));
                              if (!Number.isFinite(times)) return;
                              changeRepeat(repeat.id, { times });
                            }}
                          />
                        </label>
                      )}
                      {repeat.times !== null && repeat.pass > 0 ? (
                        <p className="text-sm text-muted-foreground">
                          {finished ? "Done. " : ""}Completed {Math.min(repeat.pass, repeat.times)} of {repeat.times}.
                        </p>
                      ) : null}
                      {repeat.times === null && !repeat.open ? (
                        <p className="text-sm text-muted-foreground">You stopped this repeat.</p>
                      ) : null}
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {repeat.pass > 0 || !repeat.open ? (
                          <button
                            type="button"
                            className="w-fit text-sm underline-offset-4 hover:underline"
                            aria-label={`Reset repeat ${at + 1}`}
                            onClick={() =>
                              update((current) => ({
                                ...current,
                                workflowRepeats: current.workflowRepeats.map((item) =>
                                  item.id === repeat.id ? { ...item, pass: 0, open: true } : item,
                                ),
                              }))
                            }
                          >
                            {repeat.open ? "Reset repeats" : "Start again"}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="w-fit text-sm underline-offset-4 hover:underline"
                          aria-label={`Remove repeat ${at + 1}`}
                          onClick={() => commit(cards, repeats.filter((item) => item.id !== repeat.id))}
                        >
                          Remove repeat
                        </button>
                      </div>
                    </div>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  disabled={!marks.includes(0)}
                  onClick={() => {
                    const next = addRepeat(cards, repeats, createId("repeat"));
                    if (next) commit(cards, next);
                  }}
                >
                  {repeats.length ? "Add another repeat" : "Add a repeat"}
                </Button>
                {repeats.length > 0 && !marks.includes(0) ? (
                  <p className="text-sm leading-6 text-muted-foreground">
                    Every step is already in a repeat. Shorten one to make room for another.
                  </p>
                ) : null}
              </fieldset>
            </div>
          </div>
          <DialogFooter className="shrink-0">
            {customized ? (
              <button type="button" className="text-sm underline-offset-4 hover:underline" onClick={useSuggestedOrder}>
                Use the suggested order
              </button>
            ) : null}
            <Button type="button" onClick={() => setCustomizing(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
