"use client";

import { useId, useMemo } from "react";
import { useProject } from "@/components/project-provider";
import { joinedDraft } from "@/lib/project-data";
import { renderMap } from "@/lib/mind-picture";
import { referenceSources, resolveReference } from "@/lib/reference";
import { pagePieces, plainText } from "@/lib/rich-text";

/**
 * One page of the project, shown read-only beside the page being worked on. `token` is the page
 * it is set to; `onToken` changes it.
 */
export function ReferPanel({
  currentToken,
  token,
  onToken,
  heading = false,
}: {
  currentToken: string;
  token: string;
  onToken: (token: string) => void;
  /** Shows a "Reference" heading, for when the panel is not inside a card that already names it. */
  heading?: boolean;
}) {
  const { project } = useProject();
  const fieldId = useId();
  const sources = referenceSources(project);
  const options = sources.filter((option) => option.token !== currentToken);
  const selected: string = (resolveReference(token, sources, currentToken) ?? options[0])?.token ?? "brainstorm";
  const showsBrainstorm = selected === "brainstorm";

  // The brainstorm page is shown with its pictures. If the mind map has not been added to the page
  // as a picture, the map as it stands now is drawn under the page so it can still be seen from here.
  const pieces = useMemo(() => (showsBrainstorm ? pagePieces(project.brainstormDoc) : []), [showsBrainstorm, project.brainstormDoc]);
  const hasPicture = pieces.some((piece) => piece.kind === "picture");
  const liveMap = useMemo(() => {
    if (!showsBrainstorm || hasPicture) return null;
    const picture = renderMap(project.mindNodes, project.mindLinks);
    return typeof picture === "string" ? null : picture;
  }, [showsBrainstorm, hasPicture, project.mindNodes, project.mindLinks]);

  function textFor(value: string) {
    if (value === "research") {
      const notes = plainText(project.researchNotes).trim() || "No research notes yet.";
      const shelf = project.sources
        .map((source) => `• ${source.authors || "Unknown author"} — ${source.title || "Untitled"}`)
        .join("\n");
      return `${notes}${shelf ? `\n\nSources\n${shelf}` : ""}`;
    }
    if (value === "outline") {
      const sections = project.sections
        .map((section, index) => `${index + 1}. ${section.title}${section.note.trim() ? `\n   ${section.note.trim().replace(/\n/g, "\n   ")}` : ""}`)
        .join("\n");
      return `${project.claim || "No working claim yet."}${sections ? `\n\n${sections}` : ""}`;
    }
    if (value === "draft") return joinedDraft(project) || "The draft pages are empty.";
    if (value.startsWith("section:")) {
      const id = value.slice("section:".length);
      return plainText(project.drafts[id] ?? "").trim() || "This section is empty.";
    }
    return (
      project.sources
        .map((source) => `${source.authors || "Unknown author"} (${source.year || "year?"}). ${source.title || "Untitled"}`)
        .join("\n") || "No sources saved."
    );
  }

  return (
    <section aria-label="Reference">
      {heading ? <h2 className="serif mb-2 text-2xl">Reference</h2> : null}
      <label className="block text-sm" htmlFor={fieldId}>
        Page to show beside this one
      </label>
      <select id={fieldId} className="field-select mt-1" value={selected} onChange={(event) => onToken(event.target.value)}>
        {options.map((option) => (
          <option key={option.token} value={option.token}>
            {option.label}
          </option>
        ))}
      </select>
      {selected === "brainstorm" ? (
        <div className="serif mt-3 grid max-h-[50vh] gap-3 overflow-auto text-base leading-7">
          {pieces.length === 0 && !liveMap ? <p>The brainstorm page is empty.</p> : null}
          {pieces.map((piece, index) =>
            piece.kind === "picture" ? (
              // eslint-disable-next-line @next/next/no-img-element -- a picture held in the page itself, not a file to optimize
              <img key={index} className="refer-picture" src={piece.value} alt={piece.alt} />
            ) : (
              <p key={index} className="whitespace-pre-wrap">
                {piece.value}
              </p>
            ),
          )}
          {liveMap ? (
            <figure>
              <figcaption className="kicker mb-1">Mind map</figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element -- drawn in the browser from the map */}
              <img className="refer-picture" src={liveMap.src} alt={liveMap.alt} />
            </figure>
          ) : null}
        </div>
      ) : (
        <div className="serif mt-3 max-h-[50vh] overflow-auto whitespace-pre-wrap text-base leading-7">{textFor(selected)}</div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Read only. Edits stay on the card you opened.</p>
    </section>
  );
}
