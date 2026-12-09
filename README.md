# WritAIble

WritAIble is a writing desk for high school seniors and first-year college students. It breaks an academic assignment into steps you can visit in any order: brainstorm, research, outlining, a rough-draft page for each outline section, revise and edit, and formatting.

Each step keeps its own page. You can open another page beside it, and ask a tutor that quotes your writing and asks you to decide what to do next. The tutor does not replace the draft.

Projects are saved in this browser. They are not stored on a server.

## Run it locally

```bash
npm install
npm run dev
```

Open the address the dev server prints. Projects stay in that browser. `npm test` checks citations, the workflow, the on-device tutor, and the disclosure.

## The tutor

With no key set, the tutor is built in. It quotes the open page and asks a next question. That page stays on this device, and the AI use log labels the note as an on-device prompt.

To use Gemini later, copy `.env.example` to `.env.local`, set `GEMINI_API_KEY`, and restart the dev server. The key stays in that file. The server reads it and sends it to Google only as the `x-goog-api-key` header. Optional: `GEMINI_MODEL` (the default is `gemini-3.1-flash-lite`, chosen because it answers in a few seconds on Google's free tier and is rarely overloaded; if that model is at its rate limit, overloaded, slow, or retired, the server tries `gemini-3.5-flash-lite` and then `gemini-4-hydrogen`, which is more capable but slower and limited to 20 free requests a day). A failed or refused call leaves the draft as you left it, and you can try again.

## What is saved

Projects, sources, drafts, and the AI use log live in the browser’s local storage. PDF files are not uploaded. Adding a PDF keeps the file name and the notes you type. Zotero imports accept a BibTeX or RIS paste.

The AI use log can mark a note Used, Adapted, or Didn’t use, and the disclosure preview lets you choose which excerpts to copy.
