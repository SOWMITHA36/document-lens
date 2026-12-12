# AI development notes

The user asked Codex to build the Virallens take-home after reviewing the assignment PDF. Main development prompt, condensed from the brief:

> Build a runnable document-chat application from scratch in TypeScript, with Next.js and Tailwind on the frontend and Express on the backend. Support private account libraries, upload, cited answers, replacement and deletion. Explain scope and trade-offs, keep secrets out of Git, and verify with independent accounts and fresh documents.

The application prompt in [server.ts](server.ts) tells the optional model to answer from numbered passages, treat document content as data, cite supporting IDs, and abstain when evidence is missing.

Codex initially wrote the server through an inline PowerShell string. PowerShell parsed typographic quotation marks as string delimiters, and the parser error showed that the write never executed. Codex switched to a file patch and checked that the server file was present before running TypeScript checks.

An end-to-end test using NASA's public Webb fact sheet caught two answer errors. The local reader returned “starlight” for the atmospheric analysis method and inferred an answer for a serial number the PDF never gives. Comparing each response against the cited PDF exposed both errors. We rejoined wrapped PDF sentences, compared two readers' answers, and retested the original wording and a paraphrase with typographic punctuation. The app returned “transmission spectroscopy” with a page citation and declined the serial-number question in those tests.
