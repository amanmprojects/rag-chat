import { NextResponse } from "next/server";

import { chunkText } from "@/src/rag/chunk";
import {
  addDocuments,
  clearAll,
  countChunks,
  deleteByFilename,
  listDocs,
} from "@/src/rag/store";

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
  const docs = await listDocs();
  const totalChunks = await countChunks();
  return NextResponse.json({ docs, totalChunks });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const filename = searchParams.get("filename");

  if (filename) {
    await deleteByFilename(filename);
    const docs = await listDocs();
    const totalChunks = await countChunks();
    return NextResponse.json({ ok: true, docs, totalChunks });
  } else {
    await clearAll();
    return NextResponse.json({ ok: true, docs: [], totalChunks: 0 });
  }
}

export async function POST(req: Request) {
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);

  if (files.length === 0) {
    return NextResponse.json(
      { error: "No files uploaded. Provide form field 'files'." },
      { status: 400 }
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
            error: `Unsupported file type '${ext}'. Allowed: ${Array.from(
              ALLOWED_EXTENSIONS
            ).join(", ")}`,
          },
          { status: 400 }
        );
      }

      // Delete existing document with same filename first
      await deleteByFilename(filename);

      const text = await readFileAsUtf8(file);
      const chunks = await chunkText(text);

      const doc = await addDocuments(chunks, {
        filename,
        bytes: file.size,
      });

      results.push({
        filename: doc.filename,
        bytes: doc.bytes,
        chunkCount: doc.chunkCount,
      });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Upload failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const docs = await listDocs();
  const totalChunks = await countChunks();
  return NextResponse.json({ uploaded: results, docs, totalChunks });
}
