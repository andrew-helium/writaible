import { Suspense } from "react";
import { StepDesk } from "@/components/step-desk";

export default function StepPage() {
  return (
    <Suspense
      fallback={
        <main id="main" className="mx-auto max-w-3xl px-6 py-16">
          <p className="kicker">Opening the page</p>
        </main>
      }
    >
      <StepDesk />
    </Suspense>
  );
}
