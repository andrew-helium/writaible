"use client";

import { useEffect, useId, useState } from "react";
import { Check, Lock, Shirt, Star } from "lucide-react";
import { CompanionArt, type CompanionMood } from "@/components/companion-art";
import { updateCompanion, useCompanion } from "@/components/companion-store";
import { useProject } from "@/components/project-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  COMPANION_ITEMS,
  GROUP_LABELS,
  MINUTE_GOAL,
  NAME_LIMIT,
  SECTION_MIN_WORDS,
  SECTION_STARS,
  WORD_GOAL,
  clearGoal,
  dismissCheer,
  goalProgress,
  goalStars,
  isFinished,
  isOwned,
  previewLook,
  renameCompanion,
  setGoal,
  setSectionFinished,
  setTimerRunning,
  unlockItem,
  wearItem,
  type CompanionGroup,
  type CompanionItem,
  type GoalKind,
} from "@/lib/companion";
import { plainText } from "@/lib/rich-text";
import { countWords } from "@/lib/text";

const GROUPS: CompanionGroup[] = ["character", "sweater", "tool", "hat", "extra", "scene"];

function stars(count: number) {
  return `${count} ${count === 1 ? "star" : "stars"}`;
}

/**
 * A small character who writes beside the writer. The card holds the goal, the list of sections to
 * tick off, and a button that opens the style shop, where stars unlock the companion's wardrobe.
 * `activity` is any number that changes as the writer types, so the companion can pick up its pace
 * while they do.
 */
export function WritingCompanion({ activity }: { activity: number }) {
  const { project } = useProject();
  const state = useCompanion();
  const fieldId = useId();

  const [kind, setKind] = useState<GoalKind>("words");
  const [amount, setAmount] = useState<Record<GoalKind, string>>({ words: "250", minutes: "25" });
  const [shopOpen, setShopOpen] = useState(false);
  const [trying, setTrying] = useState<CompanionItem | null>(null);
  const [said, setSaid] = useState("");

  // The companion writes faster for a few seconds after each change to the page.
  const [seenActivity, setSeenActivity] = useState(activity);
  const [typing, setTyping] = useState(false);
  if (seenActivity !== activity) {
    setSeenActivity(activity);
    setTyping(true);
  }
  useEffect(() => {
    if (!typing) return;
    const timer = window.setTimeout(() => setTyping(false), 4000);
    return () => window.clearTimeout(timer);
  }, [typing, activity]);

  const goal = state.goal;
  const progress = goal ? goalProgress(goal) : null;
  const name = state.name.trim() || "Your companion";
  const working = goal !== null && !goal.done && (goal.kind === "words" || goal.running);
  const mood: CompanionMood = state.cheer ? "cheer" : typing ? "busy" : working ? "steady" : "rest";
  // A style being tried on shows only in the shop. The card keeps what the companion really wears.
  const shopLook = trying ? previewLook(state.look, trying.id, trying.group) : state.look;

  const range = kind === "words" ? WORD_GOAL : MINUTE_GOAL;
  const typed = Number(amount[kind]);
  const target = Number.isFinite(typed) ? Math.min(range.max, Math.max(range.min, Math.round(typed))) : range.choices[1];
  const unit = kind === "words" ? "words" : "minutes";

  let message = `Hi, I’m ${name}. Set a goal and I’ll write alongside you.`;
  if (state.cheer) message = "That’s worth celebrating. Nice work.";
  else if (goal?.done) message = "That goal is done. Set another whenever you’re ready.";
  else if (goal && progress && goal.kind === "words") {
    message = `${progress.left} ${progress.left === 1 ? "word" : "words"} to go. I’m working on my own page beside you.`;
  } else if (goal && progress && goal.running) {
    message = `About ${progress.left} ${progress.left === 1 ? "minute" : "minutes"} left. I’m writing too.`;
  } else if (goal) message = "The timer is paused. I’ll wait for you.";

  function pick(item: CompanionItem) {
    if (isOwned(state, item.id)) {
      setTrying(null);
      updateCompanion((current) => wearItem(current, item.id, item.group));
      const out = item.group === "extra" && state.look.extras.includes(item.id);
      setSaid(out ? `${item.name} put away.` : `${item.name} chosen.`);
      return;
    }
    setTrying(item);
    setSaid(`Trying ${item.name}. It costs ${stars(item.cost)}.`);
  }

  function unlock(item: CompanionItem) {
    updateCompanion((current) => unlockItem(current, item.id, item.group));
    setTrying(null);
    setSaid(`${item.name} unlocked.`);
  }

  return (
    <section className="pal-card" aria-label="Writing companion">
      <div className="pal-stage">
        <CompanionArt look={state.look} mood={mood} label={`${name}, your writing companion, at a desk.`} />
      </div>
      <p className="pal-say">{message}</p>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <label className="block text-xs text-muted-foreground" htmlFor={`${fieldId}-name`}>
            Companion’s name
          </label>
          <Input
            id={`${fieldId}-name`}
            value={state.name}
            maxLength={NAME_LIMIT}
            className="mt-1 h-8 w-36"
            onChange={(event) => updateCompanion((current) => renameCompanion(current, event.target.value))}
          />
        </div>
        <p className="pal-stars">
          <Star aria-hidden="true" />
          {stars(state.stars)} to spend
        </p>
      </div>

      {state.cheer ? (
        <div className="pal-cheer" role="status">
          <p className="text-sm font-medium">{state.cheer.text}</p>
          <p className="mt-0.5 text-sm">You earned {stars(state.cheer.stars)} to spend in the style shop.</p>
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => updateCompanion(dismissCheer)}>
            Thanks
          </Button>
        </div>
      ) : null}

      <h3 className="kicker mt-5">Goal</h3>
      {goal && progress ? (
        <div className="mt-2">
          <p className="text-sm">
            {goal.kind === "words"
              ? `${progress.done} of ${goal.target} words written`
              : `${progress.done} of ${goal.target} minutes spent writing`}
            {goal.done ? ". Goal met." : ""}
          </p>
          <div
            className="pal-bar mt-2"
            role="progressbar"
            aria-label={goal.kind === "words" ? "Words written toward the goal" : "Minutes spent toward the goal"}
            aria-valuemin={0}
            aria-valuemax={goal.target}
            aria-valuenow={progress.done}
          >
            <span style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
          </div>
          {goal.done ? null : (
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {goal.kind === "words"
                ? "Words you add anywhere in this project count. Deleting does not take them back."
                : "The timer runs while a writing page is open and in view."}{" "}
              Worth {stars(goal.stars)}.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {goal.kind === "minutes" && !goal.done ? (
              <Button type="button" size="sm" onClick={() => updateCompanion((current) => setTimerRunning(current, !goal.running))}>
                {goal.running ? "Pause timer" : "Resume timer"}
              </Button>
            ) : null}
            <Button type="button" size="sm" variant={goal.done ? "default" : "outline"} onClick={() => updateCompanion(clearGoal)}>
              {goal.done ? "Set another goal" : "Change goal"}
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="mt-2"
          onSubmit={(event) => {
            event.preventDefault();
            updateCompanion((current) => setGoal(current, kind, target));
          }}
        >
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of goal">
            {(["words", "minutes"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className="pal-chip"
                aria-pressed={kind === option}
                onClick={() => setKind(option)}
              >
                {option === "words" ? "Word count" : "Time writing"}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {range.choices.map((choice) => (
              <button
                key={choice}
                type="button"
                className="pal-chip"
                aria-pressed={target === choice}
                onClick={() => setAmount((current) => ({ ...current, [kind]: String(choice) }))}
              >
                {choice}
              </button>
            ))}
            <label className="sr-only" htmlFor={`${fieldId}-amount`}>
              {kind === "words" ? "Words to write" : "Minutes to write for"}
            </label>
            <Input
              id={`${fieldId}-amount`}
              type="number"
              inputMode="numeric"
              min={range.min}
              max={range.max}
              value={amount[kind]}
              className="h-8 w-20"
              onChange={(event) => setAmount((current) => ({ ...current, [kind]: event.target.value }))}
            />
            <span className="text-sm text-muted-foreground">{unit}</span>
          </div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Between {range.min} and {range.max} {unit}. A goal of {target} {unit} is worth {stars(goalStars(kind, target))}.
          </p>
          <Button type="submit" size="sm" className="mt-2">
            Start goal
          </Button>
        </form>
      )}

      <h3 className="kicker mt-5">Sections finished</h3>
      {project.sections.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Add sections in Outline, and you can tick them off here as you finish them.</p>
      ) : (
        <>
          <ul className="mt-2 grid gap-1.5">
            {project.sections.map((section, index) => {
              const words = countWords(plainText(project.drafts[section.id] ?? ""));
              const done = isFinished(state, project.id, section.id);
              const ready = done || words >= SECTION_MIN_WORDS;
              const title = section.title.trim() || `Section ${index + 1}`;
              return (
                <li key={section.id}>
                  <label className="pal-section" data-done={done || undefined} data-off={!ready || undefined}>
                    <input
                      type="checkbox"
                      checked={done}
                      disabled={!ready}
                      onChange={(event) =>
                        updateCompanion((current) => setSectionFinished(current, project.id, section.id, title, event.target.checked))
                      }
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {ready ? `${words} ${words === 1 ? "word" : "words"}` : `Write at least ${SECTION_MIN_WORDS} words first`}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Tick a section when you decide it is finished. Each one earns {stars(SECTION_STARS)} the first time.
          </p>
        </>
      )}

      <Button type="button" variant="outline" className="mt-3 w-full" onClick={() => setShopOpen(true)}>
        <Shirt aria-hidden="true" />
        Open the style shop
      </Button>

      <Dialog
        open={shopOpen}
        onOpenChange={(open) => {
          setShopOpen(open);
          if (!open) setTrying(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="serif text-2xl">Style shop</DialogTitle>
            <DialogDescription>
              Goals and finished sections earn stars. Choose a locked style to try it on {name} before you spend any.
            </DialogDescription>
          </DialogHeader>
          <div className="pal-shop">
            <div className="pal-shop-top">
              <div className="pal-stage">
                <CompanionArt look={shopLook} mood="rest" label={`${name} wearing the styles chosen here.`} />
              </div>
              <p className="pal-stars mt-2">
                <Star aria-hidden="true" />
                {stars(state.stars)} to spend
              </p>
            </div>
            {trying ? (
              <div className="pal-try">
                <p className="text-sm">
                  Trying <strong>{trying.name}</strong>: {stars(trying.cost)}.
                  {state.stars < trying.cost ? ` You need ${trying.cost - state.stars} more.` : ""}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" disabled={state.stars < trying.cost} onClick={() => unlock(trying)}>
                    Unlock for {stars(trying.cost)}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setTrying(null);
                      setSaid("Put back.");
                    }}
                  >
                    Put it back
                  </Button>
                </div>
              </div>
            ) : null}
            {GROUPS.map((group) => (
              <div key={group} className="mt-3" role="group" aria-label={GROUP_LABELS[group]}>
                <p className="text-xs font-medium">{GROUP_LABELS[group]}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {COMPANION_ITEMS.filter((item) => item.group === group).map((item) => {
                    const owned = isOwned(state, item.id);
                    const worn = group === "extra" ? state.look.extras.includes(item.id) : state.look[group] === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="pal-chip"
                        aria-pressed={owned ? worn : trying?.id === item.id && trying.group === group}
                        data-locked={!owned || undefined}
                        onClick={() => pick(item)}
                      >
                        {owned ? worn ? <Check aria-hidden="true" /> : null : <Lock aria-hidden="true" />}
                        {item.name}
                        {owned ? null : (
                          <span className="pal-cost">
                            <span className="sr-only">, locked, </span>
                            {item.cost}
                            <Star aria-hidden="true" />
                            <span className="sr-only">{item.cost === 1 ? "star" : "stars"}</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <p className="sr-only" role="status">
              {said}
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
