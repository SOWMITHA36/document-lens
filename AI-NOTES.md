# AI development notes

I used Codex to assist with implementation, testing, and documentation.

## Main prompts

- Build a document-chat app from scratch using TypeScript, Next.js, Tailwind CSS, and Express. Support private accounts, document upload, cited answers, replacement, and deletion.
- Use semantic retrieval so users can ask questions in their own words. Verify answers against cited evidence and decline when that evidence is insufficient.

## Where I challenged the AI's recommendation

The first version used keyword search to keep setup simple. I tested natural questions whose wording differed from the uploaded résumé and saw the app decline even when the answer was present. I asked for semantic retrieval instead of adding a rule for each failed question. The revised design embeds questions and passages, retrieves by meaning, and checks the proposed answer against its source. I retested with a résumé and NASA's public Webb fact sheet, including a paraphrased question and a question the PDF could not answer.
