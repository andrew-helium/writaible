"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useProject } from "@/components/project-provider";
import { buttonVariants } from "@/components/ui/button";
import { projectWordCount } from "@/lib/project-data";

export function TopBar({
  trail,
  actions,
}: {
  trail?: string;
  actions?: React.ReactNode;
}) {
  const { project, saveError } = useProject();
  const words = projectWordCount(project);
  const goal = project.wordGoal || 500;
  const [lofi, setLofi] = useState(false);
  const audio = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    const title = project.title.trim();
    document.title = title ? `${title} · WritAIble` : "WritAIble";
  }, [project.title]);

  useEffect(() => {
    return () => audio.current?.stop();
  }, []);

  function toggleLofi() {
    const next = !lofi;
    setLofi(next);
    document.documentElement.classList.toggle("is-lofi", next);
    audio.current?.stop();
    audio.current = null;
    if (!next) return;
    try {
      const ctx = new AudioContext();
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 420;
      const gain = ctx.createGain();
      gain.gain.value = 0.03;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
      audio.current = {
        stop() {
          try {
            source.stop();
          } catch {
            /* already stopped */
          }
          void ctx.close();
        },
      };
    } catch {
      audio.current = null;
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="group flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-full border border-border bg-card" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M3 3.5h4.2c.7 1.3 1.1 2.2 1.1 4.5 0-2.3.4-3.2 1.1-4.5H13" stroke="currentColor" strokeWidth="1.2" />
              <path d="M8 3.2v9.3" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </span>
          <span className="min-w-0">
            <span className="serif block text-lg leading-none tracking-tight">WritAIble</span>
            {trail ? <span className="kicker mt-1 block truncate">{trail}</span> : null}
          </span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <div className="topbar-extra hidden min-w-28 sm:block">
            <p className="kicker mb-1 text-right">
              {words} / {goal}
            </p>
            <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.min(100, Math.round((words / goal) * 100))}%` }}
              />
            </div>
            <span className="sr-only">
              {words} of {goal} words across this project
            </span>
          </div>
          <button
            type="button"
            className={buttonVariants({ variant: lofi ? "default" : "outline", size: "sm" })}
            aria-pressed={lofi}
            onClick={toggleLofi}
          >
            Lofi
          </button>
          <Link href="/log" className={buttonVariants({ variant: "outline", size: "sm" })}>
            AI use log
          </Link>
          {actions}
        </div>
      </div>
      {saveError ? (
        <p className="mx-auto max-w-6xl px-4 pb-2 text-sm text-destructive sm:px-6" role="status">
          {saveError}
        </p>
      ) : null}
    </header>
  );
}
