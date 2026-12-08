"use client";

import { useEffect, useState } from "react";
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
import { STEP_META, STEPS, type StepKey, type WorkflowCard, type WorkflowLoop } from "@/lib/types";
import { createId } from "@/lib/text";
import {
  LOOP_TIMES_LIMIT,
  WORKFLOW_LIMIT,
  WORKFLOW_NOTE_LIMIT,
  addWorkflowCard,
  cleanLoop,
  loopBounds,
  moveCard,
  moveCardTo,
  uniqueStepOrder,
  workflowCards,
} from "@/lib/workflow";

export function WorkflowEditor({ active }: { active: boolean }) {
  const { project, update } = useProject();
  const [customizing, setCustomizing] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [addKind, setAddKind] = useState<StepKey>("draft");
  const cards = workflowCards(project.workflow);
  const loop = cleanLoop(cards, project.workflowLoop);
  const bounds = loopBounds(cards, loop);
  const customized = project.workflow !== null || project.workflowLoop !== null;

  useEffect(() => {
    if (!active) setCustomizing(false);
  }, [active]);

  function commit(nextCards: WorkflowCard[], nextLoop: WorkflowLoop | null) {
    const cleaned = cleanLoop(nextCards, nextLoop);
    update((current) => {
      const previous = cleanLoop(workflowCards(current.workflow), current.workflowLoop);
      const loopChanged = JSON.stringify(previous) !== JSON.stringify(cleaned);
      return {
        ...current,
        workflow: nextCards,
        workflowLoop: cleaned,
        customOrder: uniqueStepOrder(nextCards),
        loopPass: loopChanged ? 0 : current.loopPass,
        loopOpen: loopChanged ? true : current.loopOpen,
      };
    });
  }

  function dropOn(id: string, source: string | null) {
    if (!source || source === id) {
      setDragging(null);
      setOver(null);
      return;
    }
    commit(moveCardTo(cards, source, cards.findIndex((card) => card.id === id)), loop);
    setDragging(null);
    setOver(null);
  }

  function label(card: WorkflowCard, index: number) {
    return `${String(index + 1).padStart(2, "0")} ${STEP_META[card.step].label}`;
  }

  function useSuggestedOrder() {
    update((current) => ({
      ...current,
      workflow: null,
      workflowLoop: null,
      customOrder: null,
      loopPass: 0,
      loopOpen: true,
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
          : "Suggested order, following the Purdue OWL stages: brainstorm, outline, draft, revise, then polish. Research stays with the early steps."}
        {loop
          ? loop.times === null
            ? " A loop runs until you stop it."
            : ` A loop repeats ${loop.times} ${loop.times === 1 ? "time" : "times"}.`
          : ""}
      </p>
      <ol className="mt-4 grid gap-2">
        {cards.map((card, index) => {
          const meta = STEP_META[card.step];
          const inLoop = bounds ? index >= bounds.start && index <= bounds.end : false;
          return (
            <li key={card.id} className="border-b border-border py-2">
              <div className="flex items-baseline gap-3">
                <span className="kicker w-8">{String(index + 1).padStart(2, "0")}</span>
                <span className="serif text-xl leading-tight">{meta.label}</span>
                {inLoop ? <span className="kicker">Loop</span> : null}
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
              Drag a step, or use Up and Down. Add another copy of any step, write a short description, or loop a stretch of the list.
            </DialogDescription>
          </DialogHeader>
          <div className="workflow-dialog-body">
            <ol className="workflow-dialog-steps">
              {cards.map((card, index) => {
                const meta = STEP_META[card.step];
                const inLoop = bounds ? index >= bounds.start && index <= bounds.end : false;
                return (
                  <li
                    key={card.id}
                    className={`workflow-card${dragging === card.id ? " is-dragging" : ""}${over === card.id ? " is-over" : ""}${inLoop ? " is-loop" : ""}`}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (dragging && dragging !== card.id) setOver(card.id);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      dropOn(card.id, dragging || event.dataTransfer.getData("text/plain"));
                    }}
                  >
                    <button
                      type="button"
                      className="workflow-handle"
                      draggable
                      aria-label={`Drag ${meta.label}`}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/plain", card.id);
                        event.dataTransfer.effectAllowed = "move";
                        setDragging(card.id);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                    >
                      <GripVertical aria-hidden="true" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="kicker">
                            {String(index + 1).padStart(2, "0")}
                            {inLoop ? " · Loop" : ""}
                          </p>
                          <p className="serif text-xl leading-tight">{meta.label}</p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Move ${meta.label} up`}
                            disabled={index === 0}
                            onClick={() => commit(moveCard(cards, card.id, -1), loop)}
                          >
                            Up
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Move ${meta.label} down`}
                            disabled={index === cards.length - 1}
                            onClick={() => commit(moveCard(cards, card.id, 1), loop)}
                          >
                            Down
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${meta.label}`}
                            disabled={cards.length === 1}
                            onClick={() => commit(cards.filter((item) => item.id !== card.id), loop)}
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
                            loop,
                          )
                        }
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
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
                    onClick={() => commit(addWorkflowCard(cards, addKind, createId("step")), loop)}
                  >
                    Add
                  </Button>
                  <p className="text-sm text-muted-foreground">
                    {cards.length} of {WORKFLOW_LIMIT} steps
                  </p>
                </div>
              </div>
              <fieldset className="grid gap-3 rounded-xl border border-border p-3">
                <legend className="px-1 text-sm font-medium">Loop</legend>
                {loop ? (
                  <>
                    <label className="grid gap-1 text-sm" htmlFor="loop-start">
                      From
                      <select
                        id="loop-start"
                        className="field-select"
                        value={loop.startId}
                        onChange={(event) => commit(cards, { ...loop, startId: event.target.value })}
                      >
                        {cards.map((card, index) => (
                          <option key={card.id} value={card.id}>
                            {label(card, index)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm" htmlFor="loop-end">
                      To
                      <select
                        id="loop-end"
                        className="field-select"
                        value={loop.endId}
                        onChange={(event) => commit(cards, { ...loop, endId: event.target.value })}
                      >
                        {cards.map((card, index) => (
                          <option key={card.id} value={card.id}>
                            {label(card, index)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-sm" htmlFor="loop-until-stop">
                      <input
                        id="loop-until-stop"
                        type="checkbox"
                        checked={loop.times === null}
                        onChange={(event) =>
                          commit(cards, { ...loop, times: event.target.checked ? null : 2 })
                        }
                      />
                      Stop when I decide
                    </label>
                    {loop.times === null ? null : (
                      <label className="text-sm" htmlFor="loop-times">
                        Repeat
                        <Input
                          id="loop-times"
                          type="number"
                          min={1}
                          max={LOOP_TIMES_LIMIT}
                          value={loop.times}
                          className="mt-1 max-w-24"
                          onChange={(event) => {
                            const times = Math.trunc(Number(event.target.value));
                            if (!Number.isFinite(times)) return;
                            commit(cards, { ...loop, times });
                          }}
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      className="w-fit text-sm underline-offset-4 hover:underline"
                      onClick={() => commit(cards, null)}
                    >
                      Remove loop
                    </button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      commit(cards, { startId: cards[0].id, endId: cards[cards.length - 1].id, times: null })
                    }
                  >
                    Loop
                  </Button>
                )}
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
