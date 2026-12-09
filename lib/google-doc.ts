/**
 * Builds the Word export address for a Google Docs link. Only the document id is taken from
 * the link, so the server never fetches an address the writer supplied.
 */
export function googleDocExportUrl(link: string) {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com") return null;
  const match = url.pathname.match(/^\/document\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,120})(?:\/|$)/);
  if (!match) return null;
  return `https://docs.google.com/document/d/${match[1]}/export?format=docx`;
}
