import { inflateRawSync } from "node:zlib";

const MAX_XML_BYTES = 8 * 1024 * 1024;

/** Reads one file out of a zip archive. Returns null when the archive is not readable. */
function zipEntry(buf: Buffer, name: string): Buffer | null {
  let eocd = -1;
  const floor = Math.max(0, buf.length - 22 - 65535);
  for (let index = buf.length - 22; index >= floor; index -= 1) {
    if (buf.readUInt32LE(index) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  for (let entry = 0; entry < count; entry += 1) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) return null;
    const method = buf.readUInt16LE(offset + 10);
    const size = buf.readUInt32LE(offset + 20);
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const local = buf.readUInt32LE(offset + 42);
    if (buf.toString("utf8", offset + 46, offset + 46 + nameLength) === name) {
      if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) return null;
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      if (start + size > buf.length) return null;
      const data = buf.subarray(start, start + size);
      if (method === 0) return data.length <= MAX_XML_BYTES ? data : null;
      if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_XML_BYTES });
      return null;
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

function decodeEntities(value: string) {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16) || 32))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10) || 32))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/**
 * Pulls the text out of a Word .docx file, one paragraph per block. Paragraphs in a heading
 * style come back as "# Heading" lines. Returns null when the file is not a readable .docx.
 */
export function docxToText(file: Buffer): string | null {
  let xml = "";
  try {
    const entry = zipEntry(file, "word/document.xml");
    if (!entry) return null;
    xml = entry.toString("utf8");
  } catch {
    return null;
  }
  const blocks: string[] = [];
  for (const match of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const paragraph = match[0];
    const text = decodeEntities(
      paragraph
        .replace(/<w:tab\/>/g, " ")
        .replace(/<w:(br|cr)[^>]*\/>/g, " ")
        .replace(/<w:instrText[^>]*>[\s\S]*?<\/w:instrText>/g, "")
        .replace(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<[^>]+>/g, (_, run?: string) => run ?? ""),
    )
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    const heading = /<w:pStyle w:val="(?:Heading|heading|Title)[^"]*"/.test(paragraph);
    blocks.push(heading ? `# ${text}` : text);
  }
  return blocks.join("\n\n");
}

interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const MAX_NODES = 400_000;

/** A small parser for the well-formed XML inside Office files. Returns null on anything odd. */
function parseXml(xml: string): XmlNode | null {
  const root: XmlNode = { name: "#root", attrs: {}, children: [], text: "" };
  const stack = [root];
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s>/!?]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let count = 0;
  for (const match of xml.matchAll(token)) {
    const parent = stack[stack.length - 1];
    if (match[1]) {
      if (stack.length > 1) stack.pop();
    } else if (match[2]) {
      count += 1;
      if (count > MAX_NODES) return null;
      const attrs: Record<string, string> = {};
      for (const attr of (match[3] ?? "").matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        attrs[attr[1]] = decodeEntities(attr[2] ?? attr[3] ?? "");
      }
      const node: XmlNode = { name: match[2], attrs, children: [], text: "" };
      parent.children.push(node);
      if (!match[4]) stack.push(node);
    } else if (match[5]) {
      parent.children.push({ name: "#text", attrs: {}, children: [], text: decodeEntities(match[5]) });
    }
  }
  return root;
}

function child(node: XmlNode | undefined, name: string) {
  return node?.children.find((item) => item.name === name);
}

function find(node: XmlNode, name: string): XmlNode | undefined {
  for (const item of node.children) {
    if (item.name === name) return item;
    const deeper = find(item, name);
    if (deeper) return deeper;
  }
  return undefined;
}

function findAll(node: XmlNode, name: string, out: XmlNode[] = []) {
  for (const item of node.children) {
    if (item.name === name) out.push(item);
    else findAll(item, name, out);
  }
  return out;
}

/** Word writes a toggle such as bold as <w:b/>, and turns it off with w:val="0" or "false". */
function isOn(node: XmlNode | undefined) {
  if (!node) return false;
  const value = node.attrs["w:val"];
  return value !== "0" && value !== "false" && value !== "none";
}

function escapeText(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(value: string) {
  return escapeText(value).replace(/"/g, "&quot;");
}

const HIGHLIGHTS: Record<string, string> = {
  yellow: "#fff3a3",
  green: "#c8f0c8",
  cyan: "#c9f1f5",
  magenta: "#ffd3e4",
  blue: "#cfe4ff",
  red: "#ffd0cc",
  lightGray: "#e6e6e6",
  darkYellow: "#ffdcb0",
};

const TAB_HTML = '<span style="white-space: pre">\t</span>';

interface DocxParts {
  links: Map<string, string>;
  /** numId -> level -> true when the level is bulleted. */
  bullets: Map<string, Map<string, boolean>>;
}

function runHtml(run: XmlNode) {
  const props = child(run, "w:rPr");
  let html = "";
  for (const item of run.children) {
    if (item.name === "w:t") html += escapeText(item.children.map((part) => part.text).join(""));
    else if (item.name === "w:tab") html += TAB_HTML;
    else if (item.name === "w:br" || item.name === "w:cr") html += item.attrs["w:type"] === "page" ? "" : "<br>";
    else if (item.name === "w:noBreakHyphen") html += "-";
  }
  if (!html || !props) return html;
  const styles: string[] = [];
  const color = child(props, "w:color")?.attrs["w:val"] ?? "";
  if (/^[0-9a-fA-F]{6}$/.test(color) && color !== "000000") styles.push(`color: #${color.toLowerCase()}`);
  const highlight = HIGHLIGHTS[child(props, "w:highlight")?.attrs["w:val"] ?? ""];
  if (highlight) styles.push(`background-color: ${highlight}`);
  if (styles.length > 0) html = `<span style="${styles.join("; ")}">${html}</span>`;
  const vertical = child(props, "w:vertAlign")?.attrs["w:val"];
  if (vertical === "superscript") html = `<sup>${html}</sup>`;
  if (vertical === "subscript") html = `<sub>${html}</sub>`;
  if (isOn(child(props, "w:strike"))) html = `<s>${html}</s>`;
  if (isOn(child(props, "w:u"))) html = `<u>${html}</u>`;
  if (isOn(child(props, "w:i"))) html = `<em>${html}</em>`;
  if (isOn(child(props, "w:b"))) html = `<strong>${html}</strong>`;
  return html;
}

function inlineHtml(node: XmlNode, parts: DocxParts): string {
  let html = "";
  for (const item of node.children) {
    if (item.name === "w:r") html += runHtml(item);
    else if (item.name === "w:hyperlink") {
      const inner = inlineHtml(item, parts);
      const target = parts.links.get(item.attrs["r:id"] ?? "") ?? "";
      html += /^https?:\/\//i.test(target) ? `<a href="${escapeAttr(target)}">${inner}</a>` : inner;
    } else if (item.name === "w:del" || item.name === "w:pPr" || item.name === "w:moveFrom") continue;
    else if (item.name.startsWith("w:") && item.children.length > 0) html += inlineHtml(item, parts);
  }
  return html;
}

function blockStyle(props: XmlNode | undefined) {
  const styles: string[] = [];
  const align = child(props, "w:jc")?.attrs["w:val"];
  if (align === "center") styles.push("text-align: center");
  else if (align === "right" || align === "end") styles.push("text-align: right");
  else if (align === "both" || align === "distribute") styles.push("text-align: justify");
  const firstLine = Number(child(props, "w:ind")?.attrs["w:firstLine"] ?? 0);
  if (firstLine >= 200 && firstLine <= 2880) styles.push(`text-indent: ${Math.round((firstLine / 1440) * 100) / 100}in`);
  return styles.length > 0 ? ` style="${styles.join("; ")}"` : "";
}

function blocksHtml(container: XmlNode, parts: DocxParts): string {
  let html = "";
  const lists: string[] = [];
  const closeLists = (depth: number) => {
    while (lists.length > depth) html += `</li></${lists.pop()}>`;
  };
  for (const item of container.children) {
    if (item.name === "w:sdt") {
      const content = child(item, "w:sdtContent");
      if (content) {
        closeLists(0);
        html += blocksHtml(content, parts);
      }
      continue;
    }
    if (item.name === "w:tbl") {
      closeLists(0);
      let rows = "";
      for (const row of item.children.filter((node) => node.name === "w:tr")) {
        const cells = row.children
          .filter((node) => node.name === "w:tc")
          .map((cell) => {
            const lines = cell.children.filter((node) => node.name === "w:p").map((paragraph) => inlineHtml(paragraph, parts));
            return `<td>${lines.filter(Boolean).join("<br>") || "<br>"}</td>`;
          });
        if (cells.length > 0) rows += `<tr>${cells.join("")}</tr>`;
      }
      if (rows) html += `<table><tbody>${rows}</tbody></table>`;
      continue;
    }
    if (item.name !== "w:p") continue;
    const props = child(item, "w:pPr");
    const inner = inlineHtml(item, parts);
    if (!inner.replace(/<br>/g, "").trim()) {
      closeLists(0);
      continue;
    }
    const style = child(props, "w:pStyle")?.attrs["w:val"] ?? "";
    const numbering = child(props, "w:numPr");
    const numId = child(numbering, "w:numId")?.attrs["w:val"] ?? "";
    const heading = style.match(/^heading\s?([1-9])$/i);
    if (numbering && numId && numId !== "0" && !heading) {
      const level = Math.min(Number(child(numbering, "w:ilvl")?.attrs["w:val"] ?? 0) || 0, 5);
      const tag = parts.bullets.get(numId)?.get(String(level)) === false ? "ol" : "ul";
      closeLists(level + 1);
      if (lists.length === level + 1) {
        if (lists[level] === tag) html += "</li>";
        else {
          html += `</li></${lists.pop()}>`;
        }
      }
      while (lists.length < level + 1) {
        lists.push(tag);
        html += `<${tag}>`;
      }
      html += `<li>${inner}`;
      continue;
    }
    closeLists(0);
    const attrs = blockStyle(props);
    if (heading) html += `<h${Math.min(Number(heading[1]), 3)}${attrs}>${inner}</h${Math.min(Number(heading[1]), 3)}>`;
    else if (/^title$/i.test(style)) html += `<h1${attrs}>${inner}</h1>`;
    else if (/quote/i.test(style)) html += `<blockquote${attrs}>${inner}</blockquote>`;
    else html += `<p${attrs}>${inner}</p>`;
  }
  closeLists(0);
  return html;
}

/**
 * Converts a Word .docx file to simple HTML for the paper editor: headings, paragraphs, lists,
 * tables, links, and basic character formatting. Fonts, sizes, images, footnotes, and comments
 * are left out. Returns null when the file is not a readable .docx.
 */
export function docxToHtml(file: Buffer): string | null {
  try {
    const main = zipEntry(file, "word/document.xml");
    if (!main) return null;
    const tree = parseXml(main.toString("utf8"));
    const body = tree ? find(tree, "w:body") : undefined;
    if (!body) return null;

    const parts: DocxParts = { links: new Map(), bullets: new Map() };
    const rels = zipEntry(file, "word/_rels/document.xml.rels");
    const relTree = rels ? parseXml(rels.toString("utf8")) : null;
    if (relTree) {
      for (const rel of findAll(relTree, "Relationship")) {
        if (rel.attrs.TargetMode === "External" && rel.attrs.Id) parts.links.set(rel.attrs.Id, rel.attrs.Target ?? "");
      }
    }
    const numbering = zipEntry(file, "word/numbering.xml");
    const numTree = numbering ? parseXml(numbering.toString("utf8")) : null;
    if (numTree) {
      const abstract = new Map<string, Map<string, boolean>>();
      for (const item of findAll(numTree, "w:abstractNum")) {
        const levels = new Map<string, boolean>();
        for (const level of item.children.filter((node) => node.name === "w:lvl")) {
          levels.set(level.attrs["w:ilvl"] ?? "0", child(level, "w:numFmt")?.attrs["w:val"] === "bullet");
        }
        abstract.set(item.attrs["w:abstractNumId"] ?? "", levels);
      }
      for (const item of findAll(numTree, "w:num")) {
        const levels = abstract.get(child(item, "w:abstractNumId")?.attrs["w:val"] ?? "");
        if (levels && item.attrs["w:numId"]) parts.bullets.set(item.attrs["w:numId"], levels);
      }
    }
    return blocksHtml(body, parts);
  } catch {
    return null;
  }
}

/** Turns plain text into paragraphs for the paper editor. */
export function textToHtml(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeText(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
