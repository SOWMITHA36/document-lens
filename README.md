# Document Lens

Sign up, upload your documents, and ask questions with source passages you can verify.

## Run locally

Use Node.js 22.18+ or 24 LTS. Install dependencies once with `npm ci`. Run **`npm start`** to start the Next.js UI and Express API together, then open http://127.0.0.1:3000.

The app works locally without credentials. In **Account → Settings**, choose **Short answers when available** for extracted facts with citations or **Full source passages** to show the matching text directly. You can also open citations by default. To enable generated RAG answers, copy `.env.example` to `.env.local`, set `OPENAI_API_KEY`, and restart. The generated mode then appears in Settings and sends the question and up to four relevant passages to OpenAI when generation runs. Only Express reads the key. Preferences are stored per account in the current browser.

## How it works

- Next.js and Tailwind render the interface. Same-origin requests proxy to an Express server bound to loopback. Both are written in TypeScript.
- Express stores accounts, expiring sessions, and searchable passages in a local JSON file. Passwords use salted scrypt. Cookies are HTTP-only and SameSite Strict. Every library operation resolves a session and scopes its lookup to that account.
- Upload PDF, UTF-8 text, or Markdown. PDF.js extracts selectable text page by page. Overlapping passages preserve PDF page numbers. The app stores extracted passages and discards the original upload.
- The API ranks only the account's current passages by question-term coverage and inverse frequency. It abstains below a coverage threshold. With a model configured, it asks for an evidence-grounded answer and accepts only source IDs it provided. The interface shows the server's source title, version, page when available, and exact passage. In excerpt mode it labels the retrieved passage as an excerpt.
- **Replace** swaps the current version in one write after parsing succeeds. **Delete** removes its passages from the active store. Each in-flight answer rechecks retrieved source versions before responding. Chat history lives in the current browser view and clears after a replacement or deletion in that view.

## Scope and trade-offs

Phone-number questions look for number patterns in the current library and show their source passages. In local mode, broad overview questions use introductory excerpts or recognizable résumé topics. A phone-shaped number can still be an identifier, so the result labels it as possible.

I would defend querying only the active documents owned by the signed-in account. It puts tenant isolation and document lifecycle ahead of ranking quality. The local single-process store makes the first version easy to run and allows an atomic file rename for each write. Multiple API instances would need transactional shared storage, per-user limits, and backed-up deployment operations.

Keyword retrieval makes ranking transparent and runnable without a vector service, but it misses paraphrases and can retrieve a related passage that lacks the answer. Excerpt mode reports what it found. Generation uses a prompt that treats documents as untrusted and a server-side source-ID check. A valid citation still cannot prove that every generated claim follows from the evidence. Adversarial content and unsupported claims are the biggest model risks; excerpts and direct source inspection help users verify answers.

This version extracts selectable PDF text and uses text positions to preserve likely row breaks and column spacing. Complex tables can still lose relationships between cells, and scanned PDFs need OCR. I deferred semantic table parsing, OCR, embedding search, document previews, follow-up context, and persistent chat to keep setup small and prioritize source lifecycle. The local store contains extracted text in plaintext and assumes a trusted OS account. Deletion applies to the active store, with separate handling needed for backups, external provider retention, and answers already delivered to another browser tab. The local demo uses HTTP. Internet deployment would require HTTPS, secure cookies, and stronger abuse controls.

## Checks

- `npm run check` checks TypeScript.
- With the app running, `npm run smoke` checks registration, PDF upload and page citations, retrieval, account isolation, replacement, deletion, and abstention in local excerpt mode. It creates two throwaway accounts in the running store. Run against disposable data.
- [AI development notes](AI-NOTES.md) document the main prompts and a correction.
