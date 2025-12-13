import { connect } from "@lancedb/lancedb";
import { LanceDB } from "@langchain/community/vectorstores/lancedb";
import type { Document } from "@langchain/core/documents";
import { NvidiaEmbeddings } from "./embeddings";

const DB_DIR = process.env.RAG_LANCEDB_DIR ?? ".rag/lancedb";
const TABLE_NAME = process.env.RAG_TABLE_NAME ?? "rag_docs";

const embeddings = new NvidiaEmbeddings();

let vectorStoreInstance: LanceDB | null = null;

export type StoredDoc = {
  filename: string;
  uploadedAt: number;
  bytes: number;
  chunkCount: number;
};

export type RagSource = {
  filename: string;
  excerpt: string;
  score: number;
};

export async function getVectorStore(): Promise<LanceDB> {
  if (vectorStoreInstance) {
    return vectorStoreInstance;
  }

  const db = await connect(DB_DIR);
  const tableNames = await db.tableNames();

  if (tableNames.includes(TABLE_NAME)) {
    const table = await db.openTable(TABLE_NAME);
    vectorStoreInstance = new LanceDB(embeddings, { table });
  } else {
    // Create empty store - LanceDB will create table on first addDocuments
    vectorStoreInstance = new LanceDB(embeddings, {
      uri: DB_DIR,
      tableName: TABLE_NAME,
    });
  }

  return vectorStoreInstance;
}

export async function addDocuments(
  texts: string[],
  metadata: { filename: string; bytes: number }
): Promise<StoredDoc> {
  const store = await getVectorStore();
  const uploadedAt = Date.now();

  const documents: Document[] = texts.map((text, index) => ({
    pageContent: text,
    metadata: {
      filename: metadata.filename,
      bytes: metadata.bytes,
      uploadedAt,
      chunkIndex: index,
    },
  }));

  await store.addDocuments(documents);

  // Reset instance to ensure table is properly loaded after first add
  vectorStoreInstance = null;

  return {
    filename: metadata.filename,
    uploadedAt,
    bytes: metadata.bytes,
    chunkCount: texts.length,
  };
}

export async function similaritySearch(
  query: string,
  topK: number = 6,
  excerptChars: number = 220
): Promise<RagSource[]> {
  const store = await getVectorStore();

  try {
    const results = await store.similaritySearchWithScore(query, topK);

    return results.map(([doc, score]) => ({
      filename: doc.metadata.filename as string,
      excerpt:
        doc.pageContent.length <= excerptChars
          ? doc.pageContent
          : `${doc.pageContent.slice(0, excerptChars).trim()}…`,
      score: 1 - score, // LanceDB returns distance, convert to similarity
    }));
  } catch {
    // Table might not exist yet or be empty
    return [];
  }
}

export async function deleteByFilename(filename: string): Promise<void> {
  const db = await connect(DB_DIR);
  const tableNames = await db.tableNames();

  if (tableNames.includes(TABLE_NAME)) {
    const table = await db.openTable(TABLE_NAME);
    const escaped = filename.replaceAll("'", "''");
    // LangChain flattens metadata fields to top level
    await table.delete(`filename = '${escaped}'`);
  }

  // Reset instance to pick up changes
  vectorStoreInstance = null;
}

export async function listDocs(): Promise<StoredDoc[]> {
  const db = await connect(DB_DIR);
  const tableNames = await db.tableNames();

  if (!tableNames.includes(TABLE_NAME)) {
    return [];
  }

  const table = await db.openTable(TABLE_NAME);

  try {
    // LangChain flattens metadata to top-level columns: filename, bytes, uploadedAt, chunkIndex
    const rows = await table
      .query()
      .select(["filename", "bytes", "uploadedAt"])
      .toArray();

    // Group by filename to get unique docs
    const docsMap = new Map<string, StoredDoc>();
    for (const row of rows) {
      const filename = row.filename as string;
      if (!filename) continue;

      const existing = docsMap.get(filename);
      if (existing) {
        existing.chunkCount += 1;
      } else {
        docsMap.set(filename, {
          filename,
          bytes: (row.bytes as number) ?? 0,
          uploadedAt: (row.uploadedAt as number) ?? 0,
          chunkCount: 1,
        });
      }
    }

    return Array.from(docsMap.values()).sort(
      (a, b) => b.uploadedAt - a.uploadedAt
    );
  } catch {
    // Table exists but might be empty or have different schema
    return [];
  }
}

export async function countChunks(): Promise<number> {
  const db = await connect(DB_DIR);
  const tableNames = await db.tableNames();

  if (!tableNames.includes(TABLE_NAME)) {
    return 0;
  }

  const table = await db.openTable(TABLE_NAME);
  return await table.countRows();
}

export async function clearAll(): Promise<void> {
  const db = await connect(DB_DIR);
  const tableNames = await db.tableNames();

  if (tableNames.includes(TABLE_NAME)) {
    await db.dropTable(TABLE_NAME);
  }

  vectorStoreInstance = null;
}

