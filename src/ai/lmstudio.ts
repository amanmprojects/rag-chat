import { createOpenAI } from "@ai-sdk/openai";
import { embed, embedMany } from "ai";

export const LMSTUDIO_BASE_URL =
  process.env.LMSTUDIO_BASE_URL ?? "http://127.0.0.1:1234/v1";
export const LMSTUDIO_CHAT_MODEL =
  process.env.LMSTUDIO_CHAT_MODEL ?? "mistralai/ministral-3-3b";
export const LMSTUDIO_EMBED_MODEL =
  process.env.LMSTUDIO_EMBED_MODEL ?? "text-embedding-qwen3-embedding-0.6b";

export const lmstudio = createOpenAI({
  name: "lmstudio",
  baseURL: LMSTUDIO_BASE_URL,
  apiKey: process.env.LMSTUDIO_API_KEY ?? "lmstudio",
});

export async function embedText(text: string): Promise<number[]> {
  const { embedding } = await embed({
    model: lmstudio.embedding(LMSTUDIO_EMBED_MODEL),
    value: text,
  });
  return embedding;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const { embeddings } = await embedMany({
    model: lmstudio.embedding(LMSTUDIO_EMBED_MODEL),
    values: texts,
  });
  return embeddings;
}


