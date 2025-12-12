import type { RagChunk, RagSource } from "./types";

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    na += av * av;
    nb += bv * bv;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

export function retrieveTopK(args: {
  queryEmbedding: number[];
  chunks: RagChunk[];
  topK: number;
  excerptChars?: number;
}): RagSource[] {
  const excerptChars = args.excerptChars ?? 220;

  const scored = args.chunks.map((c) => ({
    chunk: c,
    score: cosineSimilarity(args.queryEmbedding, c.embedding),
  }));

  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, Math.max(0, args.topK)).map(({ chunk, score }) => ({
    filename: chunk.filename,
    chunkId: chunk.id,
    score,
    excerpt:
      chunk.text.length <= excerptChars
        ? chunk.text
        : `${chunk.text.slice(0, excerptChars).trim()}…`,
  }));
}


