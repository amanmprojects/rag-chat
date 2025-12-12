import { LanceDbVectorStore } from "./lancedb";
import type { VectorStore } from "./types";

const dbDir = process.env.RAG_LANCEDB_DIR ?? ".rag/lancedb";
const tablePrefix = process.env.RAG_COLLECTION_PREFIX ?? "rag";

export const vectorStore: VectorStore = new LanceDbVectorStore({
  dbDir,
  tablePrefix,
  normalizeVectors: true,
});


