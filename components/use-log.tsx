"use client";

import Link from "next/link";
import { useState } from "react";
import { useProject } from "@/components/project-provider";
import { logLine } from "@/lib/use-log";
import { cn } from "cn";

const SHORT = 5;

/**
 * A short, read-only AI use log for the whole project, newest first. Each line gives the step, the
 * day and time, what the writer asked and noted, and whether the tutor answered. The full log, where
 * entries are edited and the disclosure is built, is its own page.
 */
export function UseLog({ variant, className }: { variant: "card" | "home"; className?: string }) {
  const { project } = useProject();
  const [all, setAll] = useState(false);
  const lines = project.log.map(logLine);
  const shown = all ? lines : lines.slice(0, SHORT);
  const headingId = `use-log-${variant}`;
  const Heading = variant === "home" ? "h2" : "h3";

  return (
    <section aria-labelledby={headingId} className={cn("use-log", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Heading id={headingId} className={variant === "home" ? "serif text-2xl leading-tight" : "serif text-xl leading-tight"}>
          AI use log
        </Heading>
        <Link href="/log" className="text-xs text-muted-foreground underline underline-offset-4">
          Open the full log
        </Link>
      </div>
      {lines.length === 0 ? (
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Nothing yet. Each question you ask the tutor is listed here.</p>
      ) : (
        <ol className="use-log-list mt-2">
          {shown.map((line) => (
            <li key={line.id}>
              <p className="kicker">
                {line.step} · {line.when}
              </p>
              <p className="mt-1 text-sm leading-6">
                <span className="use-log-tag" data-outcome={line.outcome}>
                  {line.outcomeLabel}
                </span>
                {line.tool ? <span className="text-xs text-muted-foreground"> {line.tool}</span> : null}
              </p>
              {line.asked ? <p className="mt-1 text-sm leading-6">{line.outcome === "self" ? "Purpose" : "You asked"}: {line.asked}</p> : null}
              {line.choice ? <p className="mt-1 text-sm leading-6">{line.choice}</p> : null}
              {line.marked ? <p className="mt-1 text-sm leading-6">You marked it: {line.marked}</p> : null}
              {line.note ? <p className="mt-1 text-sm leading-6">Your note: {line.note}</p> : null}
            </li>
          ))}
        </ol>
      )}
      {lines.length > SHORT ? (
        <button
          type="button"
          className="mt-2 text-xs text-muted-foreground underline underline-offset-4"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show the latest 5" : `Show all ${lines.length}`}
        </button>
      ) : null}
    </section>
  );
}
