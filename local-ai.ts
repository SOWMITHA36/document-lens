import path from "node:path";

type Embedding = Float32Array;
type Passage = { documentId: string; version: number; text: string };
const encoderId = "Xenova/all-MiniLM-L6-v2";
const readerId = "onnx-community/mobilebert-uncased-squad-v2-ONNX";
const secondReaderId = "onnx-community/roberta-base-squad2-ONNX";
const runtime = () => import("@huggingface/transformers").then(library => {
  library.env.cacheDir = path.resolve(process.env.MODEL_CACHE_DIR || ".model-cache");
  return library;
});
const options = { dtype: "q8" as const, device: "cpu" as const,
  session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 } };

const loadEncoder = () => runtime().then(({ pipeline }) => pipeline("feature-extraction", encoderId, options));
const loadReader = (id: string) => runtime().then(({ pipeline }) => pipeline("question-answering", id, options));
let encoder: ReturnType<typeof loadEncoder> | undefined;
let reader: ReturnType<typeof loadReader> | undefined;
let secondReader: ReturnType<typeof loadReader> | undefined;
function getEncoder() {
  return encoder ??= loadEncoder().catch(error => { encoder = undefined; throw error; });
}
function getReader() {
  return reader ??= loadReader(readerId).catch(error => { reader = undefined; throw error; });
}
function getSecondReader() {
  return secondReader ??= loadReader(secondReaderId).catch(error => { secondReader = undefined; throw error; });
}
export async function prepareModels() {
  await getEncoder();
  await getReader();
  await getSecondReader();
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
const sentenceBreaks = new Intl.Segmenter("en", { granularity: "sentence" });
function contexts(text: string) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const sentenceSegments = (value: string) => [...sentenceBreaks.segment(value)].map(item => item.segment.trim());
  const sentences = sentenceSegments(lines.join(" "));
  const segments = [...sentences, ...lines.flatMap(sentenceSegments)].filter(Boolean);
  const windows = segments.flatMap(segment => {
    const words = segment.split(/\s+/);
    if (words.length <= 65) return [segment];
    const pieces = [];
    for (let start = 0; start < words.length; start += 40) {
      pieces.push(words.slice(start, start + 60).join(" "));
      if (start + 60 >= words.length) break;
    }
    return pieces;
  });
  // Overlapping line groups retain headings and neighboring bullets as evidence.
  const neighboring = lines.flatMap((_, index) => {
    if (index + 2 >= lines.length) return [];
    const group = lines.slice(index, index + 5).join("\n");
    return group.split(/\s+/).length <= 100 ? [group] : [];
  });
  return [...new Set([text, ...windows.filter(part => part.split(/\s+/).length >= 3), ...neighboring])];
}
type Context = Passage & { context: string };
async function embedDocument(passages: Context[]) {
  const { documentId, version } = passages[0];
  const entry = cache.get(documentId);
  if (entry?.version === version) return entry.vectors;
  const vectors = (async () => {
    const result: Embedding[] = [];
    for (let start = 0; start < passages.length; start += 12) {
      result.push(...await embed(passages.slice(start, start + 12).map(item => item.context)));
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
  const byDocument = new Map<string, (T & Context)[]>();
  for (const passage of passages) {
    const group = byDocument.get(passage.documentId) ?? [];
    group.push(...contexts(passage.text).map(context => ({ ...passage, context })));
    byDocument.set(passage.documentId, group);
  }
  const [query] = await embed([question]);
  const matches: { source: T & Context; score: number }[] = [];
  for (const group of byDocument.values()) {
    const vectors = await embedDocument(group);
    group.forEach((source, i) => matches.push({ source, score: similarity(query, vectors[i]) }));
  }
  const ranked = matches.filter(item => item.score >= 0.36).sort((a, b) => b.score - a.score);
  const isNeighborGroup = ({ source }: (typeof ranked)[number]) =>
    source.context !== source.text && source.context.includes("\n");
  // Try a direct answer before widening to neighboring lines that may include another topic.
  return [...ranked.filter(item => !isNeighborGroup(item)).slice(0, 8),
    ...ranked.filter(isNeighborGroup).slice(0, 3)];
}

async function proposeSpan(
  model: Awaited<ReturnType<typeof getReader>>, question: string, passage: string,
) {
  const output = await model(question, passage);
  const result = Array.isArray(output) ? output[0] : output;
  return { answer: result.answer.trim(), score: result.score };
}
const spanKey = (value: string) => value.toLowerCase().replace(/\s*([.,:/-])\s*/g, "$1").replace(/[.!?]+$/, "");
export async function readAnswer<T extends Context>(question: string, sources: T[]) {
  if (!sources.length) return undefined;
  const readers = await Promise.all([getReader(), getSecondReader()]);
  for (const source of sources) {
    const passage = source.context.replace(/\s+/g, " ");
    const proposals = await Promise.all(readers.map(model => proposeSpan(model, question, passage)));
    const [first, other] = proposals.map(item => spanKey(item.answer)).sort((a, b) => a.length - b.length);
    if (!first || !other.includes(first) || other === spanKey(passage) || other.length > 180) continue;
    const [weak, strong] = proposals.map(item => item.score).sort((a, b) => a - b);
    if (weak < (first === other ? 0.02 : 0.25) || strong < 0.40) continue;
    for (const candidate of proposals) {
      if (spanKey(candidate.answer) !== other) continue;
      const start = passage.toLowerCase().indexOf(candidate.answer.toLowerCase());
      if (start >= 0) return { answer: passage.slice(start, start + candidate.answer.length), source };
    }
  }
  return undefined;
}
