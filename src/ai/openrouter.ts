import { createOpenAI } from "@ai-sdk/openai";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const OPENROUTER_CHAT_MODEL =
  process.env.OPENROUTER_CHAT_MODEL ?? "mistralai/devstral-2512:free";

export const openrouter = createOpenAI({
  name: "openrouter",
  baseURL: OPENROUTER_BASE_URL,
  apiKey: process.env.OPENROUTER_API_KEY,
  headers: {
    "HTTP-Referer": process.env.OPENROUTER_HTTP_REFERER || "",
    "X-Title": process.env.OPENROUTER_X_TITLE || "RAG Chat",
  },
});

