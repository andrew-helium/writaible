"use client";

import { useEffect, useSyncExternalStore } from "react";
import { defaultCompanion, normalizeCompanion, noteTime, noteWords, type CompanionState } from "@/lib/companion";

const KEY = "writable-companion-v1";
const EVENT = "writable-companion";
const SERVER_STATE = defaultCompanion();

let cache: { raw: string | null; value: CompanionState } | null = null;

function read(): CompanionState {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (cache && cache.raw === raw) return cache.value;
  let value = defaultCompanion();
  if (raw) {
    try {
      value = normalizeCompanion(JSON.parse(raw));
    } catch {
      value = defaultCompanion();
    }
  }
  cache = { raw, value };
  return value;
}

function subscribe(listener: () => void) {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/** Changes the companion's saved state. A change that returns the same state is not saved. */
export function updateCompanion(change: (state: CompanionState) => CompanionState) {
  const current = read();
  const next = change(current);
  if (next === current) return;
  const raw = JSON.stringify(next);
  try {
    window.localStorage.setItem(KEY, raw);
    cache = { raw, value: next };
  } catch {
    // Storage is full or blocked. Keep the change for this visit.
    cache = { raw: cache?.raw ?? null, value: next };
  }
  window.dispatchEvent(new Event(EVENT));
}

/** The companion's state, shared by every card and page in this browser. */
export function useCompanion() {
  return useSyncExternalStore(subscribe, read, () => SERVER_STATE);
}

/**
 * Keeps the companion's goal up to date while a writing page is open, whether or not the
 * companion's card is showing: it counts words as they are added, and runs the timer of a minutes
 * goal while the page is visible. Renders nothing.
 */
export function CompanionTracker({ projectId, words }: { projectId: string; words: number }) {
  const goal = useCompanion().goal;
  const timing = goal !== null && goal.kind === "minutes" && goal.running && !goal.done;

  useEffect(() => {
    updateCompanion((state) => noteWords(state, projectId, words));
  }, [projectId, words]);

  useEffect(() => {
    if (!timing) return;
    let last = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      // A long gap means the page was asleep or in the background, and that time is not counted.
      const passed = Math.min(now - last, 1500);
      last = now;
      if (document.visibilityState === "visible") updateCompanion((state) => noteTime(state, passed));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [timing]);

  return null;
}
