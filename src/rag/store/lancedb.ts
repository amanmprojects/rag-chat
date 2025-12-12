import path from "node:path";
import crypto from "node:crypto";

import { connect } from "@lancedb/lancedb";

import type {
  QueryTopKArgs,
  RagSource,
  StoredChunk,
  StoredDoc,
  UpsertDocAndChunksArgs,
  VectorStore,
} from "./types";

function escapeSqlString(input: string): string {
  // LanceDB delete predicates use SQL-like expressions; single quotes must be escaped.
  return input.replaceAll("'", "''");
}

function l2Norm(vec: number[]): number {
  let sum = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const v = vec[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum);
}

function normalize(vec: number[]): number[] {
  const n = l2Norm(vec);
  if (!Number.isFinite(n) || n === 0) return vec;
  return vec.map((v) => (v ?? 0) / n);
}

function cosineSimilarity(a: number[], b: number[]): number {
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

function excerpt(text: string, excerptChars: number): string {
  return text.length <= excerptChars ? text : `${text.slice(0, excerptChars).trim()}…`;
}

export class LanceDbVectorStore implements VectorStore {
  private readonly dbDir: string;
  private readonly docsTableName: string;
  private readonly chunksTableName: string;
  private readonly normalizeVectors: boolean;

  // LanceDB types are provided by the package, but we keep these `any` to avoid
  // coupling to exact type exports across versions.
  private conn: any | null = null;

  constructor(opts: {
    dbDir: string;
    tablePrefix?: string;
    normalizeVectors?: boolean;
  }) {
    const prefix = opts.tablePrefix?.trim() || "rag";
    this.docsTableName = `${prefix}_docs`;
    this.chunksTableName = `${prefix}_chunks`;
    this.normalizeVectors = opts.normalizeVectors ?? true;

    // Resolve relative DB dirs against project root.
    this.dbDir = path.isAbsolute(opts.dbDir) ? opts.dbDir : path.join(process.cwd(), opts.dbDir);
  }

  async init(): Promise<void> {
    if (this.conn) return;
    this.conn = await connect(this.dbDir);
  }

  private async connection(): Promise<any> {
    await this.init();
    return this.conn!;
  }

  private async openTableIfExists(tableName: string): Promise<any | null> {
    const conn = await this.connection();
    try {
      return await conn.openTable(tableName);
    } catch {
      return null;
    }
  }

  async listDocs(): Promise<StoredDoc[]> {
    const docs = await this.openTableIfExists(this.docsTableName);
    if (!docs) return [];

    const rows = (await docs.query().toArray()) as StoredDoc[];
    return rows
      .filter((d) => d && typeof d.filename === "string")
      .sort((a, b) => (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0));
  }

  async countChunks(): Promise<number> {
    const chunks = await this.openTableIfExists(this.chunksTableName);
    if (!chunks) return 0;
    const count = (await chunks.countRows()) as number;
    return Number.isFinite(count) ? count : 0;
  }

  async deleteByFilename(filename: string): Promise<void> {
    const escaped = escapeSqlString(filename);
    const predicate = `filename = '${escaped}'`;

    const docs = await this.openTableIfExists(this.docsTableName);
    if (docs) {
      await docs.delete(predicate);
    }

    const chunks = await this.openTableIfExists(this.chunksTableName);
    if (chunks) {
      await chunks.delete(predicate);
    }
  }

  async clearAll(): Promise<void> {
    const conn = await this.connection();
    try {
      await conn.dropTable(this.docsTableName);
    } catch {
      // ignore
    }
    try {
      await conn.dropTable(this.chunksTableName);
    } catch {
      // ignore
    }
  }

  async upsertDocAndChunks(args: UpsertDocAndChunksArgs): Promise<StoredDoc> {
    const docId = crypto.randomUUID();
    const uploadedAt = args.uploadedAt ?? Date.now();

    const doc: StoredDoc = {
      id: docId,
      filename: args.filename,
      bytes: args.bytes,
      uploadedAt,
      chunkCount: args.chunks.length,
    };

    // Docs table
    {
      const existing = await this.openTableIfExists(this.docsTableName);
      if (existing) {
        await existing.add([doc]);
      } else {
        const conn = await this.connection();
        await conn.createTable(this.docsTableName, [doc]);
      }
    }

    // Chunks table
    if (args.chunks.length > 0) {
      const chunkRows: StoredChunk[] = args.chunks.map((c) => ({
        id: crypto.randomUUID(),
        docId,
        filename: args.filename,
        chunkIndex: c.chunkIndex,
        start: c.start,
        end: c.end,
        text: c.text,
        vector: this.normalizeVectors ? normalize(c.embedding) : c.embedding,
      }));

      const existing = await this.openTableIfExists(this.chunksTableName);
      if (existing) {
        await existing.add(chunkRows);
      } else {
        const conn = await this.connection();
        await conn.createTable(this.chunksTableName, chunkRows);
      }
    }

    return doc;
  }

  async queryTopK(args: QueryTopKArgs): Promise<RagSource[]> {
    const chunks = await this.openTableIfExists(this.chunksTableName);
    if (!chunks) return [];

    const excerptChars = args.excerptChars ?? 220;
    const q = this.normalizeVectors ? normalize(args.queryEmbedding) : args.queryEmbedding;

    const rows = (await chunks
      .vectorSearch(q)
      .distanceType("cosine")
      .limit(Math.max(0, args.topK))
      .select(["id", "filename", "text", "vector"])
      .toArray()) as Array<{ id: string; filename: string; text: string; vector: number[] }>;

    return rows.map((r) => ({
      filename: r.filename,
      chunkId: r.id,
      excerpt: excerpt(r.text ?? "", excerptChars),
      score: cosineSimilarity(q, r.vector ?? []),
    }));
  }
}


