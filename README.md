# WritAIble

WritAIble is a writing desk for high school seniors and first-year college students. It breaks an academic assignment into steps you can visit in any order: brainstorm, research, outlining, a rough-draft page for each outline section, revise and edit, and formatting.

Each step keeps its own page. You can open another page beside it, and ask a tutor that quotes your writing and asks you to decide what to do next. The tutor does not replace the draft.

One project is saved in this browser. It is not stored on a server.

## Run it locally

```bash
npm install
npm run dev
```

Open the address the dev server prints. `npm test` checks citations, the workflow, the on-device tutor, and the disclosure.

## The tutor

With no key set, the tutor is built in. It quotes the open page and asks a next question. That page stays on this device, and the AI use log labels the note as an on-device prompt.

When `GEMINI_API_KEY` is set, the server calls Google’s Gemini API (`gemini-2.5-flash`, or `GEMINI_MODEL` if you set one). The key stays on the server and is sent in the `x-goog-api-key` header. A failed or refused call leaves the draft as you left it, and you can try again.

On the published app, Gemini runs for a signed-in viewer. Choose a private or team link if you want that path. A public link keeps the built-in tutor.

## What is saved

The project, sources, drafts, and AI use log live in the browser’s local storage. PDF files are not uploaded. Adding a PDF keeps the file name and the notes you type. Zotero imports accept a BibTeX or RIS paste.

The AI use log can mark a note Used, Adapted, or Didn’t use, and the disclosure preview lets you choose which excerpts to copy.
