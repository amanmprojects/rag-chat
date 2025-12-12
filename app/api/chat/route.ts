import { streamText, type CoreMessage } from "ai";

import { OPENROUTER_CHAT_MODEL, openrouter } from "@/src/ai/openrouter";
import { embedText } from "@/src/ai/nvidia";
import { loadIndex } from "@/src/rag/index";
import { retrieveTopK } from "@/src/rag/retrieve";
import type { RagSource } from "@/src/rag/types";

export const runtime = "nodejs";

type IncomingMessage = { role: string; content: string };

function getLastUserMessage(messages: IncomingMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === "user") return messages[i]?.content ?? null;
  }
  return null;
}

function buildContext(sources: RagSource[]): string {
  if (sources.length === 0) return "";
  return sources
    .map(
      (s, i) =>
        `[#${i + 1}] ${s.filename} (score=${s.score.toFixed(3)}, chunk=${s.chunkId})\n${s.excerpt}`,
    )
    .join("\n\n");
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as
    | { messages?: IncomingMessage[] }
    | null;
  const incoming = body?.messages ?? [];

  const lastUser = getLastUserMessage(incoming);
  if (!lastUser?.trim()) {
    return new Response("Missing user message.", { status: 400 });
  }

  const index = await loadIndex();
  const queryEmbedding = await embedText(lastUser);
  const sources = retrieveTopK({
    queryEmbedding,
    chunks: index.chunks,
    topK: 6,
  });

  const system = [
    "You are a helpful assistant. Answer using ONLY the provided context when possible.",
    "If the context does not contain the answer, say you don't know and suggest what to upload.",
    "Be concise and specific.",
    "",
    sources.length ? "Context:\n" + buildContext(sources) : "Context:\n(no documents uploaded yet)",
  ].join("\n");

  const result = await streamText({
    model: openrouter.chat(OPENROUTER_CHAT_MODEL),
    system,
    messages: incoming.map(
      (m) =>
        ({
          role: m.role,
          content: m.content,
        }) as CoreMessage,
    ),
    temperature: 0.2,
  });

  const sourcesJson = JSON.stringify(sources);
  const sourcesB64 = Buffer.from(sourcesJson, "utf8").toString("base64");

  return result.toTextStreamResponse({
    headers: {
      "x-rag-sources-b64": sourcesB64,
    },
  });
}


