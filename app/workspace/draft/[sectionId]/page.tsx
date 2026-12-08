import { Suspense } from "react";
import { SectionDesk } from "@/components/section-desk";

export default function SectionPage() {
  return (
    <Suspense
      fallback={
        <main id="main" className="mx-auto max-w-3xl px-6 py-16">
          <p className="kicker">Opening the page</p>
        </main>
      }
    >
      <SectionDesk />
    </Suspense>
  );
}
