import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

export const textSplitter = new RecursiveCharacterTextSplitter({
  chunkSize: 1100,
  chunkOverlap: 220,
});

export async function chunkText(text: string): Promise<string[]> {
  const docs = await textSplitter.createDocuments([text]);
  return docs.map((doc) => doc.pageContent);
}
