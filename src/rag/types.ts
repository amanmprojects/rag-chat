export type RagDoc = {
  id: string;
  filename: string;
  uploadedAt: number;
  bytes: number;
  chunkCount: number;
};

export type RagChunk = {
  id: string;
  docId: string;
  filename: string;
  chunkIndex: number;
  start: number;
  end: number;
  text: string;
  embedding: number[];
};

export type RagIndex = {
  version: 1;
  docs: Record<string, RagDoc>;
  chunks: RagChunk[];
};

export type RagSource = {
  filename: string;
  chunkId: string;
  excerpt: string;
  score: number;
};


