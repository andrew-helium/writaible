"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="mx-auto max-w-xl px-6 py-16">
      <h1 className="serif text-3xl">This page hit a snag.</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Your project is still in this browser. Try the page again.</p>
      <button type="button" className="mt-4 underline" onClick={() => reset()}>
        Try again
      </button>
    </main>
  );
}
