"use client";

import { useProject } from "@/components/project-provider";
import { findCitations, formatReference, matchingSource, missingFields } from "@/lib/citations";
import { STYLE_LINKS } from "@/lib/style-guides";
import type { CitationStyle } from "@/lib/types";

export function FormatShelf({ text }: { text: string }) {
  const { project, update } = useProject();
  const citations = findCitations(text);

  return (
    <section aria-labelledby="citation-heading">
      <p className="kicker">Style in use</p>
      <label className="sr-only" htmlFor="format-style">
        Citation style
      </label>
      <select
        id="format-style"
        className="field-select mt-2"
        value={project.style}
        onChange={(event) =>
          update((current) => ({ ...current, style: event.target.value as CitationStyle }))
        }
      >
        <option value="MLA">MLA</option>
        <option value="APA">APA</option>
        <option value="Chicago">Chicago</option>
      </select>
      <ul className="mt-2 grid gap-1">
        {STYLE_LINKS[project.style].map((link) => (
          <li key={link.href}>
            <a className="text-xs underline-offset-2 hover:underline" href={link.href} target="_blank" rel="noreferrer">
              {link.label}
            </a>
          </li>
        ))}
      </ul>
      <h2 id="citation-heading" className="serif mt-5 text-2xl">
        Citation checklist
      </h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        Built from the sources you saved and the in-text citations on the open pages. Unknown fields stay open.
      </p>
      <h3 className="mt-4 text-sm font-medium">In the draft</h3>
      {citations.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No parenthetical citations were found on this page.</p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {citations.map((citation) => {
            const match = matchingSource(citation, project.sources, project.citationLinks);
            return (
              <li key={`${citation.index}-${citation.raw}`} className="rounded-xl border border-border p-2">
                <p className="text-sm">{citation.raw}</p>
                <p className="text-xs text-muted-foreground">{match ? `Matches ${match.authors || match.title}` : "No saved source matches this name."}</p>
                <label className="mt-1 block text-xs" htmlFor={`link-${citation.index}`}>
                  Which saved source is this?
                </label>
                <select
                  id={`link-${citation.index}`}
                  className="field-select mt-1"
                  value={project.citationLinks.find((link) => link.citation === citation.raw)?.sourceId ?? (match?.id ?? "")}
                  onChange={(event) => {
                    const sourceId = event.target.value;
                    update((current) => ({
                      ...current,
                      citationLinks: [
                        ...current.citationLinks.filter((link) => link.citation !== citation.raw),
                        ...(sourceId ? [{ citation: citation.raw, sourceId }] : []),
                      ],
                    }));
                  }}
                >
                  <option value="">Not linked</option>
                  {project.sources.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.authors || "Unknown author"} — {source.title || "Untitled"}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      )}
      <h3 className="mt-4 text-sm font-medium">Reference entries</h3>
      {project.sources.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">Save a source in Research and it will appear here.</p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {project.sources.map((source) => {
            const gaps = missingFields(source, project.style);
            const cited = citations.some((citation) => matchingSource(citation, [source], project.citationLinks));
            return (
              <li key={source.id} className="rounded-xl border border-border p-2">
                <p className="text-sm leading-6">{formatReference(source, project.style)}</p>
                <p className="mt-1 text-xs text-muted-foreground">{cited ? "Cited in this page." : "Not yet cited in this page."}</p>
                {gaps.length > 0 ? (
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">Confirm or add: {gaps.map((gap) => gap.label).join(", ")}.</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
