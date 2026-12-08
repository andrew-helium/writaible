import type { CitationStyle, SourceKind, SourceRecord } from "@/lib/types";

export interface FoundCitation {
  raw: string;
  name: string;
  locator: string;
  index: number;
}

export interface FieldGap {
  field: keyof SourceRecord;
  label: string;
}

const FIELD_LABELS: Partial<Record<keyof SourceRecord, string>> = {
  authors: "author",
  title: "title",
  year: "year",
  container: "container (journal, book, or site)",
  volume: "volume",
  issue: "issue",
  pages: "pages",
  publisher: "publisher",
  doi: "DOI",
  url: "URL",
  accessed: "access date",
};

const REQUIRED: Record<CitationStyle, Record<SourceKind, (keyof SourceRecord)[]>> = {
  MLA: {
    journal: ["authors", "title", "container", "volume", "issue", "year", "pages"],
    book: ["authors", "title", "publisher", "year"],
    chapter: ["authors", "title", "container", "publisher", "year", "pages"],
    webpage: ["title", "container", "url", "accessed"],
    report: ["authors", "title", "publisher", "year"],
    other: ["authors", "title", "year"],
  },
  APA: {
    journal: ["authors", "year", "title", "container", "volume", "pages", "doi"],
    book: ["authors", "year", "title", "publisher"],
    chapter: ["authors", "year", "title", "container", "pages", "publisher"],
    webpage: ["title", "year", "container", "url"],
    report: ["authors", "year", "title", "publisher"],
    other: ["authors", "year", "title"],
  },
  Chicago: {
    journal: ["authors", "title", "container", "volume", "year", "pages"],
    book: ["authors", "title", "publisher", "year"],
    chapter: ["authors", "title", "container", "publisher", "year", "pages"],
    webpage: ["title", "container", "url", "accessed"],
    report: ["authors", "title", "publisher", "year"],
    other: ["authors", "title", "year"],
  },
};

export function lastNames(authors: string) {
  if (!authors.trim()) return [];
  return authors
    .split(/\s*(?:;|&|\band\b)\s*/i)
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return "";
      if (trimmed.includes(",")) return trimmed.split(",")[0].trim();
      const bits = trimmed.split(/\s+/);
      return bits[bits.length - 1] ?? "";
    })
    .filter((name) => name && !/^(et|al\.?)$/i.test(name));
}

function collect(pattern: RegExp, text: string, nameGroup: number, locatorGroup: number) {
  const found: FoundCitation[] = [];
  pattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    found.push({
      raw: match[0],
      name: match[nameGroup].replace(/\s+et\s+al\.?/i, "").trim(),
      locator: match[locatorGroup],
      index: match.index,
    });
  }
  return found;
}

export function findCitations(text: string): FoundCitation[] {
  const patterns = [
    /\(([A-Z][A-Za-zÀ-ÿ'’\-]+(?:\s(?:&|and)\s[A-Z][A-Za-zÀ-ÿ'’\-]+)?(?:\s+et\s+al\.)?),\s*((?:n\.d\.|\d{4}[a-z]?))\)/g,
    /\b([A-Z][A-Za-zÀ-ÿ'’\-]+(?:\s(?:&|and)\s[A-Z][A-Za-zÀ-ÿ'’\-]+)?(?:\s+et\s+al\.)?)\s+\(((?:n\.d\.|\d{4}[a-z]?))\)/g,
    /\(([A-Z][A-Za-zÀ-ÿ'’\-]+(?:\s+et\s+al\.)?)\s+(\d{1,4})\)/g,
  ];
  const all = patterns.flatMap((pattern) => collect(pattern, text, 1, 2));
  all.sort((a, b) => a.index - b.index || b.raw.length - a.raw.length);
  const kept: FoundCitation[] = [];
  for (const item of all) {
    const overlaps = kept.some(
      (existing) =>
        item.index < existing.index + existing.raw.length &&
        existing.index < item.index + item.raw.length,
    );
    if (!overlaps) kept.push(item);
  }
  return kept;
}

export function citationMatchesSource(citation: FoundCitation, source: SourceRecord) {
  const names = lastNames(source.authors).map((name) => name.toLowerCase());
  const wanted = citation.name.split(/\s+/).pop()?.toLowerCase() ?? "";
  if (!wanted) return false;
  return names.some((name) => name === wanted);
}

export function matchingSource(
  citation: FoundCitation,
  sources: SourceRecord[],
  links: { citation: string; sourceId: string }[],
) {
  const linked = links.find((link) => link.citation === citation.raw);
  if (linked) {
    const chosen = sources.find((source) => source.id === linked.sourceId);
    if (chosen) return chosen;
  }
  return sources.find((source) => citationMatchesSource(citation, source)) ?? null;
}

export function missingFields(source: SourceRecord, style: CitationStyle): FieldGap[] {
  const required = REQUIRED[style][source.kind] ?? REQUIRED[style].other;
  return required
    .filter((field) => !String(source[field] ?? "").trim())
    .map((field) => ({ field, label: FIELD_LABELS[field] ?? field }));
}

function blank(value: string, label: string) {
  const trimmed = value.trim();
  return trimmed || `[${label}?]`;
}

export function formatReference(source: SourceRecord, style: CitationStyle) {
  const author = blank(source.authors, "author");
  const year = blank(source.year, "year");
  const title = blank(source.title, "title");
  const container = blank(source.container, "container");
  const publisher = blank(source.publisher, "publisher");
  const pages = blank(source.pages, "pages");
  const volume = source.volume.trim();
  const issue = source.issue.trim();
  const doi = source.doi.trim();
  const url = source.url.trim();
  const locator = doi ? `https://doi.org/${doi.replace(/^https?:\/\/doi.org\//, "")}` : url;

  if (style === "APA") {
    const apaAuthor = `${author.replace(/\.$/, "")}.`;
    if (source.kind === "book") return `${apaAuthor} (${year}). ${title}. ${publisher}.`;
    if (source.kind === "webpage") {
      return `${apaAuthor} (${year}). ${title}. ${container}. ${blank(url, "URL")}`;
    }
    const vol = volume ? `${volume}${issue ? `(${issue})` : ""}` : "[volume?]";
    return `${apaAuthor} (${year}). ${title}. ${container}, ${vol}, ${pages}. ${locator || "[DOI or URL?]"}`;
  }

  if (style === "Chicago") {
    if (source.kind === "book") return `${author}. ${title}. ${publisher}, ${year}.`;
    if (source.kind === "webpage") {
      return `${author}. “${title}.” ${container}. ${blank(url, "URL")}.`;
    }
    return `${author}. “${title}.” ${container} ${volume || "[volume?]"} (${year}): ${pages}.`;
  }

  if (source.kind === "book") return `${author}. ${title}. ${publisher}, ${year}.`;
  if (source.kind === "webpage") {
    return `${author}. “${title}.” ${container}, ${blank(url, "URL")}. Accessed ${blank(source.accessed, "access date")}.`;
  }
  const volIssue = `${volume || "[volume?]"}${issue ? `.${issue}` : ""}`;
  return `${author}. “${title}.” ${container}, vol. ${volIssue}, ${year}, pp. ${pages}.`;
}

function cleanBibValue(value: string) {
  return value.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

function kindFromBib(type: string): SourceKind {
  if (type === "article" || type === "article-journal") return "journal";
  if (type === "book") return "book";
  if (type === "incollection" || type === "inbook" || type === "chapter") return "chapter";
  if (type === "online" || type === "webpage" || type === "misc") return "webpage";
  if (type === "report" || type === "techreport") return "report";
  return "other";
}

function fromBib(type: string, fields: Record<string, string>): Partial<SourceRecord> {
  const year = (fields.year || fields.date || "").match(/\d{4}/)?.[0] ?? "";
  return {
    origin: "zotero",
    kind: kindFromBib(type),
    title: cleanBibValue(fields.title || ""),
    authors: cleanBibValue(fields.author || "").replace(/\s+and\s+/gi, "; "),
    year,
    container: cleanBibValue(fields.journal || fields.booktitle || fields.publisher || ""),
    volume: cleanBibValue(fields.volume || ""),
    issue: cleanBibValue(fields.number || fields.issue || ""),
    pages: cleanBibValue(fields.pages || "").replace(/--/g, "–"),
    publisher: cleanBibValue(fields.publisher || ""),
    doi: cleanBibValue(fields.doi || ""),
    url: cleanBibValue(fields.url || ""),
    abstract: cleanBibValue(fields.abstract || ""),
    notes: cleanBibValue(fields.note || fields.annote || ""),
  };
}

export function parseBibTeX(input: string): Partial<SourceRecord>[] {
  const sources: Partial<SourceRecord>[] = [];
  const entryRe = /@([A-Za-z]+)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = entryRe.exec(input))) {
    const type = match[1].toLowerCase();
    let i = match.index + match[0].length;
    while (i < input.length && input[i] !== ",") {
      if (input[i] === "}") break;
      i += 1;
    }
    if (input[i] !== ",") continue;
    i += 1;
    const fields: Record<string, string> = {};
    while (i < input.length) {
      while (i < input.length && /[\s,]/.test(input[i])) i += 1;
      if (i >= input.length || input[i] === "}") break;
      const nameStart = i;
      while (i < input.length && /[A-Za-z-]/.test(input[i])) i += 1;
      const name = input.slice(nameStart, i).toLowerCase();
      while (i < input.length && input[i] !== "=" && input[i] !== "}") i += 1;
      if (input[i] !== "=") break;
      i += 1;
      while (i < input.length && /\s/.test(input[i])) i += 1;
      if (!name) break;
      let value = "";
      if (input[i] === "{") {
        let depth = 1;
        i += 1;
        const start = i;
        while (i < input.length && depth > 0) {
          if (input[i] === "{") depth += 1;
          else if (input[i] === "}") depth -= 1;
          if (depth > 0) i += 1;
        }
        value = input.slice(start, i);
        if (input[i] === "}") i += 1;
      } else if (input[i] === '"') {
        i += 1;
        const start = i;
        while (i < input.length && input[i] !== '"') {
          if (input[i] === "\\") i += 1;
          i += 1;
        }
        value = input.slice(start, i);
        if (input[i] === '"') i += 1;
      } else {
        const start = i;
        while (i < input.length && input[i] !== "," && input[i] !== "\n" && input[i] !== "}") i += 1;
        value = input.slice(start, i);
      }
      fields[name] = value.replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
    }
    const source = fromBib(type, fields);
    if (source.title || source.authors) sources.push(source);
    entryRe.lastIndex = i;
  }
  return sources;
}

const RIS_KIND: Record<string, SourceKind> = {
  JOUR: "journal",
  BOOK: "book",
  CHAP: "chapter",
  ELEC: "webpage",
  WEB: "webpage",
  RPRT: "report",
  GEN: "other",
};

export function parseRIS(input: string): Partial<SourceRecord>[] {
  const blocks = input.split(/\n\s*\n/).flatMap((block) => {
    if (!/^TY\s{2}-/m.test(block)) return [];
    return [block];
  });
  const chunks = /^TY\s{2}-/m.test(input)
    ? input.split(/(?=^TY\s{2}-)/m).filter((chunk) => chunk.trim())
    : blocks;
  return chunks
    .map((chunk) => {
      const fields = new Map<string, string[]>();
      for (const line of chunk.split(/\r?\n/)) {
        const parsed = line.match(/^([A-Z0-9]{2})\s+-\s?(.*)$/);
        if (!parsed) continue;
        const list = fields.get(parsed[1]) ?? [];
        list.push(parsed[2].trim());
        fields.set(parsed[1], list);
      }
      const type = fields.get("TY")?.[0] ?? "GEN";
      const authors = (fields.get("AU") ?? fields.get("A1") ?? []).join("; ");
      const start = fields.get("SP")?.[0] ?? "";
      const end = fields.get("EP")?.[0] ?? "";
      return {
        origin: "zotero" as const,
        kind: RIS_KIND[type] ?? "other",
        title: fields.get("TI")?.[0] || fields.get("T1")?.[0] || "",
        authors,
        year: (fields.get("PY")?.[0] || fields.get("Y1")?.[0] || "").slice(0, 4),
        container: fields.get("T2")?.[0] || fields.get("JO")?.[0] || "",
        volume: fields.get("VL")?.[0] || "",
        issue: fields.get("IS")?.[0] || "",
        pages: start && end ? `${start}–${end}` : start || fields.get("SP")?.[0] || "",
        publisher: fields.get("PB")?.[0] || "",
        doi: fields.get("DO")?.[0] || "",
        url: fields.get("UR")?.[0] || "",
        abstract: fields.get("AB")?.[0] || fields.get("N2")?.[0] || "",
        notes: fields.get("N1")?.[0] || "",
      };
    })
    .filter((source) => source.title || source.authors);
}

export function parseReferences(input: string) {
  if (/@\w+\s*\{/.test(input)) return parseBibTeX(input);
  if (/^TY\s{2}-/m.test(input)) return parseRIS(input);
  return [];
}
