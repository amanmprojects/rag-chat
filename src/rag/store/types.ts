export type StoredDoc = {
  id: string;
  filename: string;
  uploadedAt: number;
  bytes: number;
  chunkCount: number;
};

export type StoredChunk = {
  id: string;
  docId: string;
  filename: string;
  chunkIndex: number;
  start: number;
  end: number;
  text: string;
  vector: number[];
};

export type RagSource = {
  filename: string;
  chunkId: string;
  excerpt: string;
  score: number;
};

export type UpsertDocAndChunksArgs = {
  filename: string;
  bytes: number;
  uploadedAt?: number;
  chunks: Array<{
    text: string;
    start: number;
    end: number;
    chunkIndex: number;
    embedding: number[];
  }>;
};

export type QueryTopKArgs = {
  queryEmbedding: number[];
  topK: number;
  excerptChars?: number;
};

export interface VectorStore {
  init(): Promise<void>;
  listDocs(): Promise<StoredDoc[]>;
  countChunks(): Promise<number>;
  upsertDocAndChunks(args: UpsertDocAndChunksArgs): Promise<StoredDoc>;
  deleteByFilename(filename: string): Promise<void>;
  clearAll(): Promise<void>;
  queryTopK(args: QueryTopKArgs): Promise<RagSource[]>;
}


