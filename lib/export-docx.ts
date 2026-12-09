import type { ExportPiece } from "@/lib/export";

/*
 * Writes the exported piece as a Word document. The piece arrives as HTML in the small set of tags
 * the page editor keeps (see ALLOWED in rich-text.ts), so this reads that set and nothing wider.
 */

// ---------------------------------------------------------------------------------------------
// Reading the HTML

interface HtmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}
type HtmlNode = HtmlElement | string;

const VOID_TAGS = new Set(["br", "hr", "img"]);
const CONTAINER_TAGS = new Set(["p", "div", "h1", "h2", "h3", "blockquote", "li", "ul", "ol", "table", "thead", "tbody", "tr", "td", "th", "hr"]);
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[name.toLowerCase()] ?? whole;
  });
}

/** Reads HTML into a tree. Tags left open are closed at the end, and a stray closing tag is skipped. */
export function parseHtml(html: string): HtmlElement {
  const root: HtmlElement = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const token = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;
  for (const match of html.matchAll(token)) {
    const top = stack[stack.length - 1];
    if (match[2] === undefined) {
      if (!match[0].startsWith("<!--")) top.children.push(decodeEntities(match[0]));
      continue;
    }
    const tag = match[2].toLowerCase();
    if (match[1]) {
      const at = stack.map((item) => item.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const attr of match[3].matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g)) {
      attrs[attr[1].toLowerCase()] = decodeEntities(attr[2] ?? attr[3] ?? attr[4] ?? "");
    }
    // A paragraph, list, or table cannot sit inside a run of text, so one that opens there ends it.
    // Nor can one sit inside a paragraph or a heading.
    if (CONTAINER_TAGS.has(tag)) {
      while (stack.length > 1 && !CONTAINER_TAGS.has(stack[stack.length - 1].tag)) stack.pop();
      if (stack.length > 1 && /^(p|h[1-3])$/.test(stack[stack.length - 1].tag)) stack.pop();
    }
    const element: HtmlElement = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(element);
    if (!VOID_TAGS.has(tag) && !match[3].trimEnd().endsWith("/")) stack.push(element);
  }
  return root;
}

function styleOf(element: HtmlElement) {
  const out: Record<string, string> = {};
  for (const part of (element.attrs.style ?? "").split(";")) {
    const at = part.indexOf(":");
    if (at > 0) out[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim();
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Turning CSS values into Word's units

const COLORS: Record<string, string> = {
  black: "000000",
  white: "FFFFFF",
  red: "FF0000",
  green: "008000",
  blue: "0000FF",
  yellow: "FFFF00",
  orange: "FFA500",
  purple: "800080",
  gray: "808080",
  grey: "808080",
  silver: "C0C0C0",
  maroon: "800000",
  navy: "000080",
  teal: "008080",
  olive: "808000",
  lime: "00FF00",
  aqua: "00FFFF",
  fuchsia: "FF00FF",
  pink: "FFC0CB",
  brown: "A52A2A",
};

/** A colour as six hex digits, or null for one that is see-through or not understood. */
function hexColor(value: string | undefined): string | null {
  const raw = (value ?? "").trim().toLowerCase();
  if (!raw) return null;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(raw);
  if (hex) return (hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit).join("") : hex[1]).toUpperCase();
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(raw);
  if (rgb) {
    if (rgb[4] !== undefined && parseFloat(rgb[4]) === 0) return null;
    return [rgb[1], rgb[2], rgb[3]].map((part) => Math.min(255, Number(part)).toString(16).padStart(2, "0")).join("").toUpperCase();
  }
  return COLORS[raw] ?? null;
}

/** A length in points, or null. An em is taken as twelve points, the size of the body text. */
function points(value: string | undefined): number | null {
  const match = /^(-?\d*\.?\d+)(px|pt|in|em|rem|cm|mm)?$/.exec((value ?? "").trim().toLowerCase());
  if (!match) return null;
  const amount = parseFloat(match[1]);
  switch (match[2]) {
    case "pt":
      return amount;
    case "in":
      return amount * 72;
    case "em":
    case "rem":
      return amount * 12;
    case "cm":
      return (amount * 72) / 2.54;
    case "mm":
      return (amount * 72) / 25.4;
    default:
      return amount * 0.75;
  }
}

const twips = (value: string | undefined) => {
  const size = points(value);
  return size === null ? null : Math.round(size * 20);
};

/** The sizes of the old `<font size>` attribute, in points. */
const FONT_SIZES = [8, 10, 12, 14, 18, 24, 36];

// ---------------------------------------------------------------------------------------------
// Runs and paragraphs

interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  vert?: "superscript" | "subscript";
  color?: string;
  fill?: string;
  /** In half-points. */
  size?: number;
  font?: string;
  link?: string;
  /** White space is kept as typed, so a tab stays a tab. */
  pre?: boolean;
}

interface ParaStyle {
  style?: string;
  align?: "left" | "center" | "right" | "both";
  /** Line spacing in 240ths of a line. */
  line?: number;
  left?: number;
  /** A first-line indent in twips. A negative one is a hanging indent. */
  firstLine?: number;
  /** `item` is shared by the paragraphs of one list item, so only the first carries the number or bullet. */
  list?: { numId: number; level: number; item?: { used: boolean } };
  /** Space after the paragraph, in twips. */
  after?: number;
  pageBreakBefore?: boolean;
  rule?: boolean;
}

const xml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (value: string) => xml(value).replace(/"/g, "&quot;");
/** Characters XML does not allow are left out. */
const printable = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "");

function runProps(style: RunStyle) {
  const link = Boolean(style.link);
  const parts: string[] = [];
  if (link) parts.push('<w:rStyle w:val="Hyperlink"/>');
  if (style.font) parts.push(`<w:rFonts w:ascii="${attr(style.font)}" w:hAnsi="${attr(style.font)}" w:cs="${attr(style.font)}"/>`);
  if (style.bold) parts.push("<w:b/>");
  if (style.italic) parts.push("<w:i/>");
  if (style.strike) parts.push("<w:strike/>");
  if (style.color) parts.push(`<w:color w:val="${style.color}"/>`);
  if (style.size) parts.push(`<w:sz w:val="${style.size}"/><w:szCs w:val="${style.size}"/>`);
  if (style.underline && !link) parts.push('<w:u w:val="single"/>');
  if (style.fill) parts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${style.fill}"/>`);
  if (style.vert) parts.push(`<w:vertAlign w:val="${style.vert}"/>`);
  return parts.length ? `<w:rPr>${parts.join("")}</w:rPr>` : "";
}

function paraProps(style: ParaStyle) {
  const parts: string[] = [];
  if (style.style) parts.push(`<w:pStyle w:val="${style.style}"/>`);
  if (style.pageBreakBefore) parts.push("<w:pageBreakBefore/>");
  if (style.list) parts.push(`<w:numPr><w:ilvl w:val="${style.list.level}"/><w:numId w:val="${style.list.numId}"/></w:numPr>`);
  if (style.rule) parts.push('<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr>');
  const spacing = [style.after !== undefined ? `w:after="${style.after}"` : "", style.line ? `w:line="${style.line}" w:lineRule="auto"` : ""].filter(Boolean);
  if (spacing.length) parts.push(`<w:spacing ${spacing.join(" ")}/>`);
  // A list sets its own indents, so only an indent the writer added on top is written.
  const left = style.left ?? 0;
  const first = style.firstLine ?? 0;
  if (!style.list && (left || first)) {
    const edge = first < 0 ? ` w:hanging="${-first}"` : first > 0 ? ` w:firstLine="${first}"` : "";
    parts.push(`<w:ind w:left="${Math.max(0, left)}"${edge}/>`);
  }
  if (style.align) parts.push(`<w:jc w:val="${style.align}"/>`);
  return parts.length ? `<w:pPr>${parts.join("")}</w:pPr>` : "";
}

const BLOCK_TAGS = new Set(["p", "div", "h1", "h2", "h3", "blockquote", "li", "ul", "ol", "table", "hr"]);
const PAGE_TWIPS = 9360; // 6.5 inches between one-inch margins
const EMU_PER_PIXEL = 9525;
const MAX_PICTURE_EMU = PAGE_TWIPS * 635;

/** The width and height written in a PNG's header, in pixels. */
function pngSize(bytes: Uint8Array): [number, number] | null {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return null;
  const read = (at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
  const width = read(16);
  const height = read(20);
  return width && height ? [width, height] : null;
}

function base64Bytes(value: string): Uint8Array | null {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

/** Builds the body of the document, and collects the links, pictures, and numbered lists it uses. */
class Writer {
  links: string[] = [];
  pictures: Uint8Array[] = [];
  /** One entry for each numbered list, so each starts again at 1. */
  numbered = 0;

  /** The paragraphs and tables an element's children make. */
  blocks(parent: HtmlElement, para: ParaStyle, run: RunStyle): string {
    const out: string[] = [];
    let runs: string[] = [];
    const flush = (style: ParaStyle = para) => {
      if (runs.length) out.push(this.paragraph(style, runs));
      runs = [];
    };
    parent.children.forEach((child, index) => {
      if (typeof child === "string" || !BLOCK_TAGS.has(child.tag)) {
        // A line break that ends a block only holds the line open in the editor.
        const last = index === parent.children.length - 1;
        if (typeof child !== "string" && child.tag === "br" && last) return;
        this.inline(child, run, runs);
        return;
      }
      flush();
      out.push(this.block(child, para, run));
    });
    flush();
    return out.join("");
  }

  private paragraph(style: ParaStyle, runs: string[]) {
    let use = style;
    if (style.list?.item) {
      // A second paragraph in the same list item lines up under the first, with no number of its own.
      if (style.list.item.used) use = { ...style, list: undefined, left: 720 * (style.list.level + 1) };
      else style.list.item.used = true;
    }
    return `<w:p>${paraProps(use)}${runs.join("")}</w:p>`;
  }

  private block(element: HtmlElement, parent: ParaStyle, run: RunStyle): string {
    const css = styleOf(element);
    const para: ParaStyle = { ...parent };
    const align = (css["text-align"] ?? "").toLowerCase();
    if (align === "center") para.align = "center";
    else if (align === "right" || align === "end") para.align = "right";
    else if (align === "justify") para.align = "both";
    else if (align === "left" || align === "start") para.align = "left";
    const height = /^\d*\.?\d+$/.test(css["line-height"] ?? "") ? parseFloat(css["line-height"]) : /^\d*\.?\d+%$/.test(css["line-height"] ?? "") ? parseFloat(css["line-height"]) / 100 : null;
    if (height && height >= 0.5 && height <= 5) para.line = Math.round(height * 240);
    const indent = twips(css["text-indent"]);
    if (indent !== null) para.firstLine = indent;
    const margin = twips(css["margin-left"]) ?? 0;
    const padding = twips(css["padding-left"]) ?? 0;
    if (margin > 0 || padding > 0) para.left = (parent.left ?? 0) + margin + padding;
    const inner = this.runStyle(element, run);

    switch (element.tag) {
      case "h1":
      case "h2":
      case "h3":
        para.style = `Heading${element.tag[1]}`;
        para.after = 0;
        break;
      case "li":
        if (para.list) para.list = { numId: para.list.numId, level: para.list.level, item: { used: false } };
        break;
      case "blockquote":
        // The editor's Increase indent is a blockquote, with or without margins of its own.
        if (!(margin > 0 || padding > 0)) para.left = (parent.left ?? 0) + 720;
        break;
      case "ul":
      case "ol": {
        const level = parent.list ? Math.min(8, parent.list.level + 1) : 0;
        if (element.tag === "ol") this.numbered += 1;
        para.list = { numId: element.tag === "ol" ? this.numbered + 1 : 1, level };
        return element.children
          .map((child) => (typeof child === "string" ? "" : child.tag === "li" ? this.block(child, para, inner) : this.blocks({ ...element, children: [child] }, para, inner)))
          .join("");
      }
      case "hr":
        return this.paragraph({ rule: true, after: 160 }, []);
      case "table":
        return this.table(element, inner);
      default:
        break;
    }

    const role = element.attrs["data-role"];
    if (role === "title" || role === "references-title") {
      para.style = role === "title" ? "Title" : "ReferencesTitle";
      para.pageBreakBefore = role === "references-title";
      para.after = 0;
    } else if (role === "reference") {
      para.left = 720;
      para.firstLine = -720;
      para.after = 0;
    } else if (role === "heading") {
      para.style = "SectionHeading";
    } else if (!para.style && !para.list && para.after === undefined) {
      // A paragraph with a first-line indent needs no gap after it. One without gets a small gap.
      para.after = (para.firstLine ?? 0) > 0 ? 0 : 160;
    }

    const body = this.blocks(element, para, inner);
    if (body) return body;
    // An empty block is still a line on the page.
    return element.tag === "li" || element.tag === "p" || element.tag === "div" || /^h\d$/.test(element.tag) ? this.paragraph(para, []) : "";
  }

  private runStyle(element: HtmlElement, parent: RunStyle): RunStyle {
    const style: RunStyle = { ...parent };
    const css = styleOf(element);
    switch (element.tag) {
      case "b":
      case "strong":
      case "th":
        style.bold = true;
        break;
      case "i":
      case "em":
        style.italic = true;
        break;
      case "u":
        style.underline = true;
        break;
      case "s":
      case "strike":
        style.strike = true;
        break;
      case "sup":
        style.vert = "superscript";
        break;
      case "sub":
        style.vert = "subscript";
        break;
      case "a":
        if (/^https?:\/\//i.test(element.attrs.href ?? "")) style.link = element.attrs.href;
        break;
      case "font": {
        const color = hexColor(element.attrs.color);
        if (color) style.color = color;
        if (element.attrs.face) style.font = element.attrs.face.split(",")[0].replace(/["']/g, "").trim();
        const size = FONT_SIZES[Number(element.attrs.size) - 1];
        if (size) style.size = size * 2;
        break;
      }
      default:
        break;
    }
    const weight = (css["font-weight"] ?? "").toLowerCase();
    if (weight) style.bold = weight === "bold" || weight === "bolder" || Number(weight) >= 600;
    const slant = (css["font-style"] ?? "").toLowerCase();
    if (slant) style.italic = slant === "italic" || slant === "oblique";
    const lines = `${css["text-decoration"] ?? ""} ${css["text-decoration-line"] ?? ""}`.toLowerCase();
    if (lines.includes("underline")) style.underline = true;
    if (lines.includes("line-through")) style.strike = true;
    const vertical = (css["vertical-align"] ?? "").toLowerCase();
    if (vertical === "super") style.vert = "superscript";
    else if (vertical === "sub") style.vert = "subscript";
    else if (vertical === "baseline") delete style.vert;
    const color = hexColor(css.color);
    if (color) style.color = color;
    const fill = hexColor(css["background-color"]);
    if (fill) style.fill = fill;
    const size = points(css["font-size"]);
    if (size !== null && size >= 4 && size <= 144) style.size = Math.round(size * 2);
    const family = (css["font-family"] ?? "").split(",")[0].replace(/["']/g, "").trim();
    if (family && !/^(inherit|initial|serif|sans-serif|monospace|var\()/i.test(family)) style.font = family;
    if (/^pre/i.test(css["white-space"] ?? "")) style.pre = true;
    return style;
  }

  private wrap(style: RunStyle, content: string) {
    const run = `<w:r>${runProps(style)}${content}</w:r>`;
    if (!style.link) return run;
    let id = this.links.indexOf(style.link);
    if (id < 0) id = this.links.push(style.link) - 1;
    return `<w:hyperlink r:id="rLink${id + 1}">${run}</w:hyperlink>`;
  }

  private inline(node: HtmlNode, style: RunStyle, runs: string[]) {
    if (typeof node === "string") {
      const words = printable(style.pre ? node : node.replace(/[ \t\r\n]+/g, " "));
      if (!words) return;
      // A paragraph does not begin with the space that sat between two tags.
      const text = runs.length || style.pre ? words : words.replace(/^ +/, "");
      if (!text) return;
      const parts = text.split(/(\t|\n)/).filter(Boolean);
      const content = parts.map((part) => (part === "\t" ? "<w:tab/>" : part === "\n" ? "<w:br/>" : `<w:t xml:space="preserve">${xml(part)}</w:t>`)).join("");
      runs.push(this.wrap(style, content));
      return;
    }
    if (node.tag === "br") {
      runs.push(this.wrap(style, "<w:br/>"));
      return;
    }
    if (node.tag === "img") {
      const picture = this.picture(node);
      if (picture) runs.push(picture);
      return;
    }
    const inner = this.runStyle(node, style);
    for (const child of node.children) this.inline(child, inner, runs);
  }

  private picture(node: HtmlElement) {
    const data = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(node.attrs.src ?? "");
    const bytes = data ? base64Bytes(data[1]) : null;
    const natural = bytes ? pngSize(bytes) : null;
    if (!bytes || !natural) return "";
    const asked = Number(node.attrs.width);
    const width = asked > 0 ? asked : natural[0];
    const height = asked > 0 ? Math.round((asked * natural[1]) / natural[0]) : natural[1];
    const scale = Math.min(1, MAX_PICTURE_EMU / (width * EMU_PER_PIXEL));
    const cx = Math.round(width * EMU_PER_PIXEL * scale);
    const cy = Math.round(height * EMU_PER_PIXEL * scale);
    const id = this.pictures.push(bytes);
    const alt = attr(printable(node.attrs.alt ?? ""));
    return (
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
      `<wp:docPr id="${id}" name="Picture ${id}" descr="${alt}"/>` +
      `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
      `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.png" descr="${alt}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="rPicture${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
      `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
    );
  }

  private table(element: HtmlElement, run: RunStyle) {
    const rows: HtmlElement[] = [];
    const collect = (node: HtmlElement) => {
      for (const child of node.children) {
        if (typeof child === "string") continue;
        if (child.tag === "tr") rows.push(child);
        else if (child.tag === "thead" || child.tag === "tbody") collect(child);
      }
    };
    collect(element);
    const cellsOf = (row: HtmlElement) => row.children.filter((child): child is HtmlElement => typeof child !== "string" && (child.tag === "td" || child.tag === "th"));
    const span = (cell: HtmlElement) => Math.max(1, Math.min(20, Number(cell.attrs.colspan) || 1));
    const columns = Math.max(0, ...rows.map((row) => cellsOf(row).reduce((sum, cell) => sum + span(cell), 0)));
    if (!columns) return "";
    const width = Math.floor(PAGE_TWIPS / columns);
    const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`;
    const body = rows
      .map((row) => {
        const cells = cellsOf(row)
          .map((cell) => {
            const content = this.blocks(cell, { after: 0 }, this.runStyle(cell, run)) || "<w:p/>";
            const wide = span(cell);
            return `<w:tc><w:tcPr><w:tcW w:w="${width * wide}" w:type="dxa"/>${wide > 1 ? `<w:gridSpan w:val="${wide}"/>` : ""}</w:tcPr>${content}</w:tc>`;
          })
          .join("");
        return cells ? `<w:tr>${cells}</w:tr>` : "";
      })
      .join("");
    if (!body) return "";
    return (
      `<w:tbl><w:tblPr><w:tblW w:w="${width * columns}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("")}</w:tblBorders>` +
      `<w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>${body}</w:tbl>` +
      // Word needs a paragraph between a table and whatever follows it.
      `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>`
    );
  }
}

// ---------------------------------------------------------------------------------------------
// The parts of the file

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function stylesXml(boldTitles: boolean) {
  const heading = (id: string, name: string, size: number, level: number) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    `<w:pPr><w:keepNext/><w:spacing w:after="0"/><w:outlineLvl w:val="${level}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  const centered = (id: string, name: string) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    `<w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr>${boldTitles ? "<w:rPr><w:b/></w:rPr>" : ""}</w:style>`;
  return (
    `${HEAD}<w:styles ${W}>` +
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>` +
    `<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="480" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
    `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style>` +
    centered("Title", "Title") +
    centered("ReferencesTitle", "References Title") +
    heading("Heading1", "heading 1", 32, 0) +
    heading("Heading2", "heading 2", 28, 1) +
    heading("Heading3", "heading 3", 24, 2) +
    heading("SectionHeading", "Section Heading", 24, 0) +
    `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>` +
    `</w:styles>`
  );
}

function numberingXml(numbered: number) {
  const bullets = ["•", "◦", "▪"];
  const formats = ["decimal", "lowerLetter", "lowerRoman"];
  const levels = (ordered: boolean) =>
    Array.from({ length: 9 }, (_, level) => {
      const indent = `<w:pPr><w:ind w:left="${720 * (level + 1)}" w:hanging="360"/></w:pPr>`;
      return ordered
        ? `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${formats[level % 3]}"/><w:lvlText w:val="%${level + 1}."/><w:lvlJc w:val="left"/>${indent}</w:lvl>`
        : `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${bullets[level % 3]}"/><w:lvlJc w:val="left"/>${indent}</w:lvl>`;
    }).join("");
  const restart = Array.from({ length: 9 }, (_, level) => `<w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="1"/></w:lvlOverride>`).join("");
  return (
    `${HEAD}<w:numbering ${W}>` +
    `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${levels(false)}</w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>${levels(true)}</w:abstractNum>` +
    `<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>` +
    Array.from({ length: numbered }, (_, index) => `<w:num w:numId="${index + 2}"><w:abstractNumId w:val="2"/>${restart}</w:num>`).join("") +
    `</w:numbering>`
  );
}

/** The files inside the Word document, by their path. Exported so they can be checked without unzipping. */
export function docxParts(piece: ExportPiece): Record<string, string | Uint8Array> {
  const writer = new Writer();
  const body = writer.blocks(parseHtml(piece.html), {}, {}) || "<w:p/>";
  const document =
    `${HEAD}<w:document ${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">` +
    `<w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const rels =
    `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rStyles" Type="${REL}/styles" Target="styles.xml"/>` +
    `<Relationship Id="rNumbering" Type="${REL}/numbering" Target="numbering.xml"/>` +
    writer.links.map((link, index) => `<Relationship Id="rLink${index + 1}" Type="${REL}/hyperlink" Target="${attr(link)}" TargetMode="External"/>`).join("") +
    writer.pictures.map((_, index) => `<Relationship Id="rPicture${index + 1}" Type="${REL}/image" Target="media/image${index + 1}.png"/>`).join("") +
    `</Relationships>`;
  const TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";
  const parts: Record<string, string | Uint8Array> = {
    "[Content_Types].xml":
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>` +
      `<Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/>` +
      `<Override PartName="/word/numbering.xml" ContentType="${TYPE}.numbering+xml"/></Types>`,
    "_rels/.rels": `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": document,
    "word/styles.xml": stylesXml(piece.style === "APA"),
    "word/numbering.xml": numberingXml(writer.numbered),
    "word/_rels/document.xml.rels": rels,
  };
  writer.pictures.forEach((bytes, index) => {
    parts[`word/media/image${index + 1}.png`] = bytes;
  });
  return parts;
}

// ---------------------------------------------------------------------------------------------
// The zip around them

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) crc = crcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A zip archive with its files stored as they are. Word reads it, and no compressor is needed to write it. */
export function zipStore(files: Record<string, string | Uint8Array>): Uint8Array {
  const encoder = new TextEncoder();
  const entries = Object.entries(files).map(([name, value]) => ({ name: encoder.encode(name), data: typeof value === "string" ? encoder.encode(value) : value }));
  const size = entries.reduce((sum, entry) => sum + 30 + 46 + entry.name.length * 2 + entry.data.length, 22);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  const central: number[] = [];
  let at = 0;
  // 1 January 1980, the earliest date the format holds, so the same piece always makes the same file.
  const header = (signature: number, entry: { name: Uint8Array; data: Uint8Array }, crc: number, local?: number) => {
    view.setUint32(at, signature, true);
    at += 4;
    if (local !== undefined) {
      view.setUint16(at, 20, true);
      at += 2;
    }
    view.setUint16(at, 20, true);
    view.setUint16(at + 2, 0x0800, true);
    view.setUint16(at + 4, 0, true);
    view.setUint16(at + 6, 0, true);
    view.setUint16(at + 8, 0x21, true);
    view.setUint32(at + 10, crc, true);
    view.setUint32(at + 14, entry.data.length, true);
    view.setUint32(at + 18, entry.data.length, true);
    view.setUint16(at + 22, entry.name.length, true);
    view.setUint16(at + 24, 0, true);
    at += 26;
    if (local !== undefined) {
      view.setUint16(at, 0, true);
      view.setUint16(at + 2, 0, true);
      view.setUint16(at + 4, 0, true);
      view.setUint32(at + 6, 0, true);
      view.setUint32(at + 10, local, true);
      at += 14;
    }
    out.set(entry.name, at);
    at += entry.name.length;
  };
  const sums = entries.map((entry) => crc32(entry.data));
  entries.forEach((entry, index) => {
    central.push(at);
    header(0x04034b50, entry, sums[index]);
    out.set(entry.data, at);
    at += entry.data.length;
  });
  const start = at;
  entries.forEach((entry, index) => header(0x02014b50, entry, sums[index], central[index]));
  const length = at - start;
  view.setUint32(at, 0x06054b50, true);
  view.setUint16(at + 4, 0, true);
  view.setUint16(at + 6, 0, true);
  view.setUint16(at + 8, entries.length, true);
  view.setUint16(at + 10, entries.length, true);
  view.setUint32(at + 12, length, true);
  view.setUint32(at + 16, start, true);
  view.setUint16(at + 20, 0, true);
  return out.subarray(0, at + 22);
}

export const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** The piece as a Word document. */
export function exportDocx(piece: ExportPiece): Uint8Array {
  return zipStore(docxParts(piece));
}
