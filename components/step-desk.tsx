"use client";

import { useParams } from "next/navigation";
import { Workspace, type Desk } from "@/components/workspace";

const DESKS = new Set(["brainstorm", "research", "outline", "draft", "revise", "format"]);

export function StepDesk() {
  const params = useParams<{ step: string }>();
  const step = Array.isArray(params.step) ? params.step[0] : params.step;
  if (!DESKS.has(step)) {
    return (
      <main id="main" className="mx-auto max-w-xl px-6 py-16">
        <h1 className="serif text-3xl">That step is not on the map.</h1>
      </main>
    );
  }
  return <Workspace desk={{ kind: step } as Desk} />;
}
