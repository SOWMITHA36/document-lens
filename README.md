# Document Lens

Sign up, upload your documents, and ask questions with source passages you can verify.

[Watch the submission demo](https://github.com/SOWMITHA36/document-lens/releases/download/submission/document-lens-demo.mp4).

## Run locally

Use Node.js 22.18+ or 24 LTS. Install dependencies once with `npm ci`. Run `npm run models` once while online to download the local search and question-answering models. Run **`npm start`** to start the Next.js UI and Express API together, then open http://127.0.0.1:3000. The server also attempts to load the models at startup. They run on the CPU and their weights are cached locally.

The app works locally without credentials. It matches questions and source passages by meaning and extracts a short answer when the local reader finds sufficient evidence. Open a citation for the full supporting passage. To enable generated RAG answers for the workspace, copy `.env.example` to `.env.local`, set `OPENAI_API_KEY`, and restart. The server may then send a question and up to four relevant passages to OpenAI. Configure this only for a workspace where users are authorized to share relevant material with the provider. Only Express reads the key.

## Password reset

The sign-in form includes **Forgot password?**. For email delivery, set `RESEND_API_KEY`, `RESET_EMAIL_FROM` (an address on your verified sender domain), and `PUBLIC_APP_URL` in `.env.local`, then restart. Use the HTTPS app URL for internet deployments. The recipient gets a single-use link that expires after 20 minutes. A successful reset revokes existing sessions and preserves the account's documents.

For a local test without sending email, start the app with `RESET_TEST_OUTBOX=1` and a disposable `DATA_DIR`. The server writes the link to `reset-outbox` inside that data directory. Keep this mode off for real accounts because the outbox contains usable reset links. Run `node reset-smoke.ts` with the same `DATA_DIR` while the local test app is running. Set `APP_URL` to test another local API address.

## How it works

- Next.js and Tailwind render the interface. Same-origin requests proxy to an Express server bound to loopback. Both are written in TypeScript.
- Express stores accounts, expiring sessions, and searchable passages in a local JSON file. Passwords use salted scrypt. Cookies are HTTP-only and SameSite Strict. Every library operation resolves a session and scopes its lookup to that account.
- Upload PDF, UTF-8 text, or Markdown. PDF.js extracts selectable text page by page. Overlapping passages preserve PDF page numbers. The app stores extracted passages and discards the original upload.
- The API embeds the question and the account's current passages with MiniLM. It indexes full passages and shorter sentence or line windows so a relevant detail can rank independently of surrounding text. Cosine similarity retrieves candidates even when they use different words. Two local readers can extract a verified source span above confidence thresholds. Where models are unavailable, keyword retrieval can still show a labeled preview. Some explicit document facts have dedicated extraction to preserve lists and formatting. Optional OpenAI generation accepts only source IDs the server provided. Citations show the file, version, page when available, and full passage.
- **Replace** swaps the current version in one write after parsing succeeds. **Delete** removes its passages from the active store. Each in-flight answer rechecks retrieved source versions before responding. Chat history lives in the current browser view and clears after a replacement or deletion in that view.

## Scope and trade-offs

Phone-number questions look for number patterns in the current library and show their source passages. In local mode, broad overview questions use introductory excerpts or recognizable résumé topics. A phone-shaped number can still be an identifier, so the result labels it as possible.

I would defend querying only the active documents owned by the signed-in account. It puts tenant isolation and document lifecycle ahead of ranking quality. The local single-process store makes the first version easy to run and allows an atomic file rename for each write. Multiple API instances would need transactional shared storage, per-user limits, and backed-up deployment operations.

Embeddings and the local readers run on the machine without sending document contents to the model download host. Passage vectors are kept in a bounded in-memory cache and invalidated on replacement or deletion. The local app rejoins wrapped PDF sentences and compares the two readers' proposed answers before returning an exact source span. The two readers can still make the same mistake, and requiring agreement can miss valid answers. Generated mode treats documents as untrusted and checks citation IDs on the server. A valid source ID alone cannot prove that every generated claim follows from that source.

This version extracts selectable PDF text and uses text positions to preserve likely row breaks and column spacing. Complex tables can still lose relationships between cells, and scanned PDFs need OCR. I deferred semantic table parsing, OCR, document previews, follow-up context, and persistent chat to keep setup small and prioritize source lifecycle. The local store contains extracted text in plaintext and assumes a trusted OS account. Deletion applies to the active store, with separate handling needed for backups, external provider retention, and answers already delivered to another browser tab. The local demo uses HTTP. Internet deployment would require HTTPS, secure cookies, and stronger abuse controls.

## Checks

- `npm run check` checks TypeScript.
- With the app running, `npm run smoke` checks registration, PDF upload and page citations, retrieval, account isolation, replacement, deletion, and abstention in local excerpt mode. It creates two throwaway accounts in the running store. Run against disposable data.
- [AI development notes](AI-NOTES.md) document the main prompts and a correction.
