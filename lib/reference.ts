import type { Project } from "@/lib/types";

export interface ReferenceSource {
  /** A step, or `section:<id>` for one draft section. */
  token: string;
  label: string;
}

/** Every page of the project a reference card can show. */
export function referenceSources(project: Project): ReferenceSource[] {
  return [
    { token: "brainstorm", label: "Brainstorm" },
    { token: "research", label: "Research notes" },
    { token: "outline", label: "Outline" },
    { token: "draft", label: "Whole rough draft" },
    ...project.sections.map((section) => ({ token: `section:${section.id}`, label: `Draft · ${section.title || "Untitled section"}` })),
    { token: "format", label: "Sources for citations" },
  ];
}

/**
 * The page a reference card shows on the step the writer is on. A card pointed at the open page
 * itself shows nothing there (null). A card pointed at a page that is gone shows the first other page.
 */
export function resolveReference(token: string, sources: ReferenceSource[], currentToken: string): ReferenceSource | null {
  if (token === currentToken) return null;
  const others = sources.filter((source) => source.token !== currentToken);
  return others.find((source) => source.token === token) ?? others[0] ?? null;
}

/** The page a new reference card should start on: the first one that is not open already. */
export function nextReference(sources: ReferenceSource[], currentToken: string, open: string[]): ReferenceSource | null {
  const others = sources.filter((source) => source.token !== currentToken);
  return others.find((source) => !open.includes(source.token)) ?? others[0] ?? null;
}
