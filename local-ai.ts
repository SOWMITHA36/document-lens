import path from "node:path";

type Embedding = Float32Array;
type Passage = { documentId: string; version: number; text: string };
const encoderId = "Xenova/all-MiniLM-L6-v2";
const readerId = "onnx-community/mobilebert-uncased-squad-v2-ONNX";
const runtime = () => import("@huggingface/transformers").then(library => {
  library.env.cacheDir = path.resolve(process.env.MODEL_CACHE_DIR || ".model-cache");
  return library;
});
const options = { dtype: "q8" as const, device: "cpu" as const,
  session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 } };

const loadEncoder = () => runtime().then(({ pipeline }) => pipeline("feature-extraction", encoderId, options));
const loadReader = () => runtime().then(({ pipeline }) => pipeline("question-answering", readerId, options));
let encoder: ReturnType<typeof loadEncoder> | undefined;
let reader: ReturnType<typeof loadReader> | undefined;
function getEncoder() {
  return encoder ??= loadEncoder().catch(error => { encoder = undefined; throw error; });
}
function getReader() {
  return reader ??= loadReader().catch(error => { reader = undefined; throw error; });
}
export async function prepareModels() {
  await getEncoder();
  await getReader();
}
async function embed(text: string[]) {
  const model = await getEncoder();
  const result = await model(text, { pooling: "mean", normalize: true });
  return (result.tolist() as number[][]).map(vector => Float32Array.from(vector));
}
const cache = new Map<string, { version: number; vectors: Promise<Embedding[]> }>();
export function discardEmbeddings(documentId: string) {
  cache.delete(documentId);
}
async function embedDocument(passages: Passage[]) {
  const { documentId, version } = passages[0];
  const entry = cache.get(documentId);
  if (entry?.version === version) return entry.vectors;
  const vectors = (async () => {
    const result: Embedding[] = [];
    for (let start = 0; start < passages.length; start += 12) {
      result.push(...await embed(passages.slice(start, start + 12).map(item => item.text)));
    }
    return result;
  })();
  if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  cache.set(documentId, { version, vectors });
  try { return await vectors; }
  catch (error) {
    if (cache.get(documentId)?.vectors === vectors) cache.delete(documentId);
    throw error;
  }
}
function similarity(left: Embedding, right: Embedding) {
  return left.reduce((sum, value, index) => sum + value * right[index], 0);
}
export async function semanticMatches<T extends Passage>(question: string, passages: T[]) {
  if (!passages.length) return [];
  const byDocument = new Map<string, T[]>();
  for (const passage of passages) {
    const group = byDocument.get(passage.documentId) ?? [];
    group.push(passage);
    byDocument.set(passage.documentId, group);
  }
  const [query] = await embed([question]);
  const matches: { source: T; score: number }[] = [];
  for (const group of byDocument.values()) {
    const vectors = await embedDocument(group);
    group.forEach((source, i) => matches.push({ source, score: similarity(query, vectors[i]) }));
  }
  return matches.filter(item => item.score >= 0.36).sort((a, b) => b.score - a.score).slice(0, 4);
}

export async function readAnswer<T extends Passage>(question: string, sources: T[]) {
  if (!sources.length) return undefined;
  const model = await getReader();
  let best: { answer: string; source: T; score: number } | undefined;
  for (const source of sources) {
    const passage = source.text.replace(/\s+/g, " ");
    const output = await model(question, passage);
    const result = Array.isArray(output) ? output[0] : output;
    const answer = result.answer.trim();
    const start = passage.toLowerCase().indexOf(answer.toLowerCase());
    if (start < 0 || !answer || answer.length > 180 || result.score < 0.55) continue;
    if (!best || result.score > best.score) {
      best = { answer: passage.slice(start, start + answer.length), source, score: result.score };
    }
  }
  return best;
}
