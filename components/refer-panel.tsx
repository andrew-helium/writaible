"use client";

import { useState } from "react";
import { useProject } from "@/components/project-provider";
import { joinedDraft } from "@/lib/project-data";
import { plainText } from "@/lib/rich-text";

export function ReferPanel({ currentToken }: { currentToken: string }) {
  const { project } = useProject();
  const options = [
    { token: "brainstorm", label: "Brainstorm" },
    { token: "research", label: "Research notes" },
    { token: "outline", label: "Outline" },
    { token: "draft", label: "Whole rough draft" },
    ...project.sections.map((section) => ({ token: `section:${section.id}`, label: `Draft · ${section.title}` })),
    { token: "revise", label: "Instructor note" },
    { token: "format", label: "Sources for citations" },
  ].filter((option) => option.token !== currentToken);
  const [token, setToken] = useState(options[0]?.token ?? "brainstorm");
  const selected = options.some((option) => option.token === token) ? token : (options[0]?.token ?? "brainstorm");

  function textFor(value: string) {
    if (value === "brainstorm") return plainText(project.brainstormDoc).trim() || "The brainstorm page is empty.";
    if (value === "research") {
      const notes = plainText(project.researchNotes).trim() || "No research notes yet.";
      const shelf = project.sources
        .map((source) => `• ${source.authors || "Unknown author"} — ${source.title || "Untitled"}`)
        .join("\n");
      return `${notes}${shelf ? `\n\nSources\n${shelf}` : ""}`;
    }
    if (value === "outline") {
      const sections = project.sections.map((section, index) => `${index + 1}. ${section.title}`).join("\n");
      return `${project.claim || "No working claim yet."}${sections ? `\n\n${sections}` : ""}`;
    }
    if (value === "draft") return joinedDraft(project) || "The draft pages are empty.";
    if (value.startsWith("section:")) {
      const id = value.slice("section:".length);
      return plainText(project.drafts[id] ?? "").trim() || "This section is empty.";
    }
    if (value === "revise") return project.instructorFeedback || "No instructor feedback pasted yet.";
    return (
      project.sources
        .map((source) => `${source.authors || "Unknown author"} (${source.year || "year?"}). ${source.title || "Untitled"}`)
        .join("\n") || "No sources saved."
    );
  }

  return (
    <section aria-labelledby="refer-heading">
      <h2 id="refer-heading" className="serif text-2xl">
        Reference
      </h2>
      <label className="mt-2 block text-sm" htmlFor="refer-card">
        Open another card beside this page
      </label>
      <select id="refer-card" className="field-select mt-1" value={selected} onChange={(event) => setToken(event.target.value)}>
        {options.map((option) => (
          <option key={option.token} value={option.token}>
            {option.label}
          </option>
        ))}
      </select>
      <div className="serif mt-3 max-h-[50vh] overflow-auto whitespace-pre-wrap text-base leading-7">{textFor(selected)}</div>
      <p className="mt-2 text-xs text-muted-foreground">Read only. Edits stay on the card you opened.</p>
    </section>
  );
}
