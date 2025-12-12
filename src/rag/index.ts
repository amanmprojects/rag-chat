import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import type { RagChunk, RagDoc, RagIndex } from "./types";

const DEFAULT_INDEX_PATH = ".rag/index.json";

function getIndexPath(): string {
  return process.env.RAG_INDEX_PATH ?? DEFAULT_INDEX_PATH;
}

function getIndexAbsPath(): string {
  return path.join(process.cwd(), getIndexPath());
}

async function ensureParentDir(filePath: string) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

let cached: RagIndex | null = null;
let cachedMtimeMs: number | null = null;

export async function loadIndex(opts?: { force?: boolean }): Promise<RagIndex> {
  const absPath = getIndexAbsPath();

  if (!opts?.force && cached) {
    try {
      const stat = await fs.stat(absPath);
      if (cachedMtimeMs === stat.mtimeMs) return cached;
    } catch {
      // file missing; fall through
    }
  }

  try {
    const raw = await fs.readFile(absPath, "utf8");
    const parsed = JSON.parse(raw) as RagIndex;
    if (parsed?.version !== 1 || !parsed.docs || !Array.isArray(parsed.chunks)) {
      throw new Error("Invalid RAG index format");
    }
    cached = parsed;
  } catch {
    cached = { version: 1, docs: {}, chunks: [] };
  }

  try {
    const stat = await fs.stat(absPath);
    cachedMtimeMs = stat.mtimeMs;
  } catch {
    cachedMtimeMs = null;
  }

  return cached!;
}

export async function saveIndex(index: RagIndex): Promise<void> {
  const absPath = getIndexAbsPath();
  await ensureParentDir(absPath);
  await fs.writeFile(absPath, JSON.stringify(index, null, 2), "utf8");
  cached = index;
  try {
    const stat = await fs.stat(absPath);
    cachedMtimeMs = stat.mtimeMs;
  } catch {
    cachedMtimeMs = null;
  }
}

export async function clearIndex(): Promise<void> {
  const absPath = getIndexAbsPath();
  cached = { version: 1, docs: {}, chunks: [] };
  cachedMtimeMs = null;
  try {
    await fs.rm(absPath, { force: true });
  } catch {
    // ignore
  }
}

export function listDocs(index: RagIndex): RagDoc[] {
  return Object.values(index.docs).sort((a, b) => b.uploadedAt - a.uploadedAt);
}

export async function deleteDocument(filename: string): Promise<void> {
  const index = await loadIndex();

  // Find all document IDs with the matching filename
  const docIdsToDelete = Object.values(index.docs)
    .filter((d) => d.filename === filename)
    .map((d) => d.id);

  if (docIdsToDelete.length === 0) {
    return; // Document doesn't exist, nothing to delete
  }

  // Remove chunks associated with these documents
  index.chunks = index.chunks.filter((c) => !docIdsToDelete.includes(c.docId));

  // Remove documents
  for (const id of docIdsToDelete) {
    delete index.docs[id];
  }

  await saveIndex(index);
}

export async function upsertDocument(args: {
  filename: string;
  bytes: number;
  chunks: Array<{
    text: string;
    start: number;
    end: number;
    chunkIndex: number;
    embedding: number[];
  }>;
}): Promise<RagDoc> {
  const index = await loadIndex();

  const docId = crypto.randomUUID();
  const uploadedAt = Date.now();

  // Remove old chunks for same filename to keep UX simple.
  const existingDocIds = Object.values(index.docs)
    .filter((d) => d.filename === args.filename)
    .map((d) => d.id);
  if (existingDocIds.length > 0) {
    index.chunks = index.chunks.filter((c) => !existingDocIds.includes(c.docId));
    for (const id of existingDocIds) delete index.docs[id];
  }

  const doc: RagDoc = {
    id: docId,
    filename: args.filename,
    uploadedAt,
    bytes: args.bytes,
    chunkCount: args.chunks.length,
  };

  const chunks: RagChunk[] = args.chunks.map((c) => ({
    id: crypto.randomUUID(),
    docId,
    filename: args.filename,
    chunkIndex: c.chunkIndex,
    start: c.start,
    end: c.end,
    text: c.text,
    embedding: c.embedding,
  }));

  index.docs[docId] = doc;
  index.chunks.push(...chunks);
  await saveIndex(index);

  return doc;
}


