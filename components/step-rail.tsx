"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import {
  BookOpen,
  FileCheck,
  House,
  Lightbulb,
  ListTree,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { useProject } from "@/components/project-provider";
import { STEP_META, type StepKey } from "@/lib/types";
import { uniqueStepOrder, workflowCards } from "@/lib/workflow";
import { cn } from "cn";

export const STEP_HREFS: Record<StepKey, string> = {
  brainstorm: "/workspace/brainstorm",
  research: "/workspace/research",
  outline: "/workspace/outline",
  draft: "/workspace/draft",
  revise: "/workspace/revise",
  format: "/workspace/format",
};

const STEP_ICONS: Record<StepKey, LucideIcon> = {
  brainstorm: Lightbulb,
  research: BookOpen,
  outline: ListTree,
  draft: PenLine,
  revise: RefreshCw,
  format: FileCheck,
};

const COLLAPSE_KEY = "writable-rail-collapsed";
const COLLAPSE_EVENT = "writable-rail-toggle";

function subscribeCollapsed(callback: () => void) {
  window.addEventListener(COLLAPSE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(COLLAPSE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

function setCollapsed(value: boolean) {
  try {
    window.localStorage.setItem(COLLAPSE_KEY, value ? "1" : "0");
  } catch {
    // Storage can be unavailable; the toggle still works for this page view.
  }
  window.dispatchEvent(new Event(COLLAPSE_EVENT));
}

function RailTab({
  href,
  label,
  Icon,
  current,
  collapsed,
}: {
  href: string;
  label: string;
  Icon: LucideIcon;
  current?: boolean;
  collapsed: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        "flex shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-2 text-center transition-colors",
        "w-[4.5rem] md:w-full",
        collapsed ? "md:justify-center md:px-0" : "md:flex-row md:gap-2.5 md:px-3 md:text-left",
        current
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span
        className={cn(
          "text-[0.68rem] leading-tight font-medium",
          collapsed ? "md:sr-only" : "md:text-sm",
        )}
      >
        {label}
      </span>
    </Link>
  );
}

/** Side tabs for moving between the steps of this project's workflow. */
export function StepRail({ current }: { current: StepKey }) {
  const { project } = useProject();
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  const steps = uniqueStepOrder(workflowCards(project.workflow));
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <nav
      aria-label="Workflow steps"
      className={cn(
        "step-rail flex gap-1 overflow-x-auto border-b border-border px-3 py-2",
        "md:sticky md:top-[57px] md:h-[calc(100dvh-57px)] md:shrink-0 md:flex-col md:overflow-x-hidden md:overflow-y-auto md:border-b-0 md:border-r md:px-2 md:py-3",
        "md:transition-[width] md:duration-200",
        collapsed ? "md:w-16" : "md:w-48",
      )}
    >
      <button
        type="button"
        onClick={() => setCollapsed(!collapsed)}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Expand step tabs" : "Collapse step tabs"}
        title={collapsed ? "Expand" : "Collapse"}
        className={cn(
          "hidden shrink-0 items-center rounded-lg py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex",
          collapsed ? "justify-center" : "justify-end px-2",
        )}
      >
        <ToggleIcon aria-hidden="true" className="size-4" />
      </button>
      <RailTab href="/" label="Project home" Icon={House} collapsed={collapsed} />
      <div aria-hidden="true" className="mx-1 w-px shrink-0 bg-border md:mx-2 md:my-1 md:h-px md:w-auto" />
      {steps.map((step) => (
        <RailTab
          key={step}
          href={STEP_HREFS[step]}
          label={STEP_META[step].label}
          Icon={STEP_ICONS[step]}
          current={step === current}
          collapsed={collapsed}
        />
      ))}
    </nav>
  );
}
