import OpenAI from "openai";

const NVIDIA_EMBED_MODEL =
  process.env.NVIDIA_EMBED_MODEL ?? "baai/bge-m3";

const NVIDIA_API_KEY = process.env.NVIDIA_API_KEY;

if (!NVIDIA_API_KEY) {
  throw new Error(
    "NVIDIA_API_KEY environment variable is required. Please set it in your .env.local file."
  );
}

const nvidiaClient = new OpenAI({
  apiKey: NVIDIA_API_KEY,
  baseURL: "https://integrate.api.nvidia.com/v1",
});

export async function embedText(text: string): Promise<number[]> {
  const response = await nvidiaClient.embeddings.create({
    input: [text],
    model: NVIDIA_EMBED_MODEL,
    encoding_format: "float",
    truncate: "NONE",
  });

  return response.data[0]?.embedding ?? [];
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const response = await nvidiaClient.embeddings.create({
    input: texts,
    model: NVIDIA_EMBED_MODEL,
    encoding_format: "float",
    truncate: "NONE",
  });

  return response.data.map((item) => item.embedding);
}

