import { NextResponse } from "next/server";

import { embedTexts } from "@/src/ai/nvidia";
import { chunkText } from "@/src/rag/chunk";
import { clearIndex, deleteDocument, listDocs, loadIndex, upsertDocument } from "@/src/rag/index";

export const runtime = "nodejs";

const ALLOWED_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".csv",
  ".log",
  ".json",
  ".yaml",
  ".yml",
]);

function getExtension(filename: string): string {
  const i = filename.lastIndexOf(".");
  return i === -1 ? "" : filename.slice(i).toLowerCase();
}

async function readFileAsUtf8(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  return new TextDecoder("utf-8", { fatal: false }).decode(buf);
}

export async function GET() {
  const index = await loadIndex();
  return NextResponse.json({
    docs: listDocs(index),
    totalChunks: index.chunks.length,
  });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const filename = searchParams.get("filename");

  if (filename) {
    // Delete specific document
    await deleteDocument(filename);
    const index = await loadIndex({ force: true });
    return NextResponse.json({
      ok: true,
      docs: listDocs(index),
      totalChunks: index.chunks.length,
    });
  } else {
    // Clear all documents (backward compatibility)
    await clearIndex();
    return NextResponse.json({ ok: true, docs: [], totalChunks: 0 });
  }
}

export async function POST(req: Request) {
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);

  if (files.length === 0) {
    return NextResponse.json(
      { error: "No files uploaded. Provide form field 'files'." },
      { status: 400 },
    );
  }

  const results: Array<{
    filename: string;
    bytes: number;
    chunkCount: number;
  }> = [];

  try {
    for (const file of files) {
      const filename = file.name || "untitled";
      const ext = getExtension(filename);
      if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
        return NextResponse.json(
          {
            error: `Unsupported file type '${ext}'. Allowed: ${Array.from(ALLOWED_EXTENSIONS).join(
              ", ",
            )}`,
          },
          { status: 400 },
        );
      }

      const text = await readFileAsUtf8(file);
      const chunks = chunkText(text, {
        chunkSize: 1100,
        overlap: 220,
        minChunkSize: 160,
        maxChunks: 2000,
      });
      const embeddings = await embedTexts(chunks.map((c) => c.text));

      await upsertDocument({
        filename,
        bytes: file.size,
        chunks: chunks.map((c, i) => ({
          text: c.text,
          start: c.start,
          end: c.end,
          chunkIndex: c.chunkIndex,
          embedding: embeddings[i] ?? [],
        })),
      });

      results.push({
        filename,
        bytes: file.size,
        chunkCount: chunks.length,
      });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Upload failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const index = await loadIndex({ force: true });
  return NextResponse.json({
    uploaded: results,
    docs: listDocs(index),
    totalChunks: index.chunks.length,
  });
}


