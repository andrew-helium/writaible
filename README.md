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

The app calls [Lovable AI](https://ai.gateway.lovable.dev) from the server when `LOVABLE_API_KEY` is set. The key stays on the server.

Without that key, or without a signed-in session on the published app, the tutor answers with an on-device prompt. The page is not sent to a model. Those notes are labeled in the AI use log. If a connected request fails, the draft stays as you left it and you can try again.

The published app uses the connected tutor only for a signed-in viewer. Choose a private or team link if you want that path. A public link keeps the on-device prompts.

## What is saved

The project, sources, drafts, and AI use log live in the browser’s local storage. PDF files are not uploaded. Adding a PDF keeps the file name and the notes you type. Zotero imports accept a BibTeX or RIS paste.

The AI use log can mark a note Used, Adapted, or Didn’t use, and the disclosure preview lets you choose which excerpts to copy.
