import { docxToHtml, textToHtml } from "@/lib/docx";
import { googleDocExportUrl } from "@/lib/google-doc";
import { allowRate, visitorId } from "@/lib/rate-limit";

const NO_STORE = { "Cache-Control": "private, no-store" };
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_HTML = 2_000_000;
const WINDOW = 10 * 60 * 1000;
const TOO_LARGE = "That document is too large. The limit is 10 MB.";
const NOT_SHARED =
  "That Google Doc could not be opened. Share it as “Anyone with the link can view,” or in Google Docs choose File, Download, Microsoft Word (.docx) and upload that file.";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

function fail(error: string, status: number) {
  return json({ ok: false, error }, status);
}

function done(html: string | null, name: string) {
  if (html === null) return fail("That Word file could not be opened. Save it again as .docx and try once more.", 400);
  if (!html.trim()) return fail("No text was found in that document.", 400);
  if (html.length > MAX_HTML) return fail(TOO_LARGE, 413);
  return json({ ok: true, html, name });
}

async function fromGoogle(link: string) {
  const exportUrl = googleDocExportUrl(link);
  if (!exportUrl) {
    return fail("That is not a Google Docs link. Copy the address of the doc, which starts with docs.google.com/document.", 400);
  }
  let response: Response;
  try {
    response = await fetch(exportUrl, { redirect: "follow", signal: AbortSignal.timeout(20000) });
  } catch {
    return fail("Google Docs did not respond. Try again, or download the doc as Word (.docx) and upload it.", 502);
  }
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !type.includes("wordprocessingml")) return fail(NOT_SHARED, 400);
  if (Number(response.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) return fail(TOO_LARGE, 413);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_FILE_BYTES) return fail(TOO_LARGE, 413);
  return done(docxToHtml(bytes), "Google Doc");
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return fail("This request was refused.", 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_FILE_BYTES + 200_000) return fail(TOO_LARGE, 413);
  if (!allowRate(`import:${visitorId(request)}`, 30, WINDOW)) return fail("Too many requests. Wait a moment and try again.", 429);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("That upload could not be read.", 400);
  }

  const link = form.get("url");
  if (typeof link === "string" && link.trim()) return fromGoogle(link.trim());

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose a file or paste a Google Docs link.", 400);
  if (file.size > MAX_FILE_BYTES) return fail(TOO_LARGE, 413);
  const name = file.name.toLowerCase();
  if (name.endsWith(".docx")) return done(docxToHtml(Buffer.from(await file.arrayBuffer())), file.name);
  if (/\.(txt|md|markdown)$/.test(name) || file.type.startsWith("text/")) return done(textToHtml(await file.text()), file.name);
  if (name.endsWith(".doc")) {
    return fail("Older .doc files are not supported. Open it in Word, save it as .docx, and upload that.", 400);
  }
  return fail("That file type is not supported. Upload a Word (.docx) or plain text file.", 400);
}
