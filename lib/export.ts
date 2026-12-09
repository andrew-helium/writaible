import { formatReference } from "@/lib/citations";
import { looksLikeHtml, plainText } from "@/lib/rich-text";
import { escapeHtml } from "@/lib/text";
import type { CitationStyle, Project } from "@/lib/types";

/** What goes into the exported piece besides the writing itself. */
export interface ExportOptions {
  /** The project's title, centred at the top. */
  title: boolean;
  /** Each section's title above its text. */
  headings: boolean;
  /** The saved sources, formatted in the project's citation style, on their own page at the end. */
  references: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = { title: true, headings: true, references: true };

/** The finished piece, ready to be turned into a file. */
export interface ExportPiece {
  title: string;
  /** A file name with no extension, made from the title. */
  fileBase: string;
  style: CitationStyle;
  /**
   * The body of the document as HTML. The writer's pages keep their formatting. The parts added
   * around them are marked with `data-role`: title, heading, references-title, reference.
   */
  html: string;
  text: string;
  words: number;
}

/** The name each style gives its list of sources. */
export function referenceHeading(style: CitationStyle) {
  return style === "APA" ? "References" : style === "MLA" ? "Works Cited" : "Bibliography";
}

/** The saved sources as the style formats them, in alphabetical order. */
export function referenceEntries(project: Project) {
  return project.sources
    .filter((source) => source.title.trim() || source.authors.trim())
    .map((source) => formatReference(source, project.style))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/** A file name made from a title: lower case, words joined by hyphens. */
export function exportFileBase(title: string) {
  const base = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return base || "writing";
}

/** A page as HTML, whether it was saved formatted or as plain words. */
function pageHtml(value: string) {
  if (looksLikeHtml(value)) return value;
  return value
    .split(/\n{2,}/)
    .filter((block) => block.trim())
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/**
 * The page shows unstyled text at 18 pixels, and its Size menu counts in pixels. The exported piece
 * sets unstyled text at 12 points, so a size the writer chose is scaled to match: 18 becomes 12
 * points, 24 becomes 16.
 */
function scaleSizes(html: string) {
  return html.replace(/<[^>]+>/g, (tag) =>
    tag.replace(/(font-size:\s*)(\d+(?:\.\d+)?)px/gi, (_, lead: string, px: string) => `${lead}${Math.round((Number(px) * 2 * 10) / 3) / 10}pt`),
  );
}

/**
 * Puts the finished piece together: the title, each section that has words in it, and the list of
 * sources. `clean` makes a page's HTML safe to show; the parts added around the pages are written
 * here and need no cleaning.
 */
export function buildExport(project: Project, options: ExportOptions, clean: (html: string) => string = (html) => html): ExportPiece {
  const title = project.title.trim() || "Untitled";
  const html: string[] = [];
  const text: string[] = [];
  if (options.title) {
    html.push(`<p data-role="title">${escapeHtml(title)}</p>`);
    text.push(title);
  }
  let words = 0;
  for (const section of project.sections) {
    const saved = project.drafts[section.id] ?? "";
    const body = plainText(saved).trim();
    if (!body && !/<img\b/i.test(saved)) continue;
    words += body.split(/\s+/).filter(Boolean).length;
    const heading = section.title.trim();
    if (options.headings && heading) {
      html.push(`<h2 data-role="heading">${escapeHtml(heading)}</h2>`);
      text.push(heading);
    }
    html.push(scaleSizes(clean(pageHtml(saved))));
    text.push(body.replace(/\n{3,}/g, "\n\n"));
  }
  const entries = options.references ? referenceEntries(project) : [];
  if (entries.length) {
    const heading = referenceHeading(project.style);
    html.push(`<p data-role="references-title">${escapeHtml(heading)}</p>`);
    html.push(...entries.map((entry) => `<p data-role="reference">${escapeHtml(entry)}</p>`));
    text.push(heading, ...entries);
  }
  return { title, fileBase: exportFileBase(title), style: project.style, html: html.join("\n"), text: `${text.join("\n\n")}\n`, words };
}

/**
 * The look of the exported piece: the layout MLA, APA, and Chicago share. Twelve-point Times New
 * Roman, double-spaced, one-inch margins. A font, size, or spacing the writer set on the page is
 * kept, because it is written on the element itself.
 */
export function exportCss(style: CitationStyle) {
  const bold = style === "APA" ? "bold" : "normal";
  return [
    "@page { size: letter; margin: 1in; }",
    "body { margin: 0; color: #000; background: #fff; font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2; overflow-wrap: break-word; }",
    ".piece { max-width: 6.5in; margin: 1in auto; }",
    "@media print { .piece { max-width: none; margin: 0; } }",
    // A paragraph with a first-line indent needs no gap after it. One without gets a small gap, so paragraphs stay apart.
    "p, div, li, blockquote { margin: 0 0 8pt; }",
    "p[style*='text-indent'] { margin-bottom: 0; }",
    "h1, h2, h3 { margin: 0; font-weight: bold; break-after: avoid; }",
    "h1 { font-size: 16pt; } h2 { font-size: 14pt; } h3 { font-size: 12pt; }",
    "h2[data-role='heading'] { font-size: 12pt; }",
    `p[data-role='title'] { margin: 0; text-align: center; font-weight: ${bold}; }`,
    `p[data-role='references-title'] { margin: 0; text-align: center; font-weight: ${bold}; break-before: page; }`,
    "p[data-role='reference'] { margin: 0; padding-left: 0.5in; text-indent: -0.5in; }",
    "ul, ol { margin: 0 0 8pt; padding-left: 0.5in; }",
    "blockquote { margin-left: 0.5in; }",
    "table { border-collapse: collapse; margin: 0 0 8pt; }",
    "td, th { border: 1px solid #000; padding: 2pt 6pt; vertical-align: top; }",
    "img { max-width: 100%; height: auto; }",
    "hr { border: 0; border-top: 1px solid #000; margin: 8pt 0; }",
    "a { color: #0563c1; }",
  ].join("\n");
}

/** The piece as a web page that stands on its own, for saving or printing. */
export function exportPage(piece: ExportPiece) {
  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(piece.title)}</title>`,
    `<style>\n${exportCss(piece.style)}\n</style>`,
    "</head>",
    "<body>",
    `<div class="piece">\n${piece.html}\n</div>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/**
 * The piece for the clipboard. A paste keeps the styles written on each element and drops a style
 * sheet, so the layout of the added parts is written onto them here.
 */
export function exportClipboardHtml(piece: ExportPiece) {
  const bold = piece.style === "APA" ? "bold" : "normal";
  const styles: Record<string, string> = {
    title: `margin: 0; text-align: center; font-weight: ${bold}`,
    heading: "margin: 0; font-size: 12pt; font-weight: bold",
    "references-title": `margin: 0; text-align: center; font-weight: ${bold}`,
    reference: "margin: 0; padding-left: 0.5in; text-indent: -0.5in",
  };
  const body = piece.html.replace(/<(p|h2) data-role="([a-z-]+)">/g, (whole, tag: string, role: string) => (styles[role] ? `<${tag} style="${styles[role]}">` : whole));
  return `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2; color: #000">${body}</div>`;
}
