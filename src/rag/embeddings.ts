import { Embeddings, type EmbeddingsParams } from "@langchain/core/embeddings";
import { embedText, embedTexts } from "@/src/ai/nvidia";

export class NvidiaEmbeddings extends Embeddings {
  constructor(params?: EmbeddingsParams) {
    super(params ?? {});
  }

  async embedQuery(text: string): Promise<number[]> {
    return embedText(text);
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return embedTexts(texts);
  }
}

