---
name: PDF ingestion + OCR
overview: Add PDF upload support by extracting per-page text (native when possible, OCR fallback for scanned pages), then reuse the existing chunk/embed/store pipeline and expose page numbers in RAG sources.
todos:
  - id: pdf-extractor
    content: Implement per-page PDF extraction with OCR fallback in src/rag/pdf.ts (pdfjs-dist + @napi-rs/canvas + tesseract.js) with safety limits.
    status: completed
  - id: types-page-metadata
    content: Add optional pageNumber fields to RagChunk/RagSource and propagate through index/retrieve/chat context.
    status: completed
  - id: upload-pdf-ingestion
    content: Update upload route to accept .pdf and ingest PDFs by extracting pages then chunking per page and embedding.
    status: completed
  - id: ui-citations
    content: Update UI and sources rendering to display page numbers and allow selecting PDFs in file picker.
    status: completed
  - id: deps
    content: Add required dependencies using pnpm and ensure Next.js node runtime imports work.
    status: completed
---

# Add PDF upload (OCR + page citations)

## Goal

Enable uploading `.pdf` files and using them in RAG chat, including **page-level citations** in the returned sources.

## Approach (fits current architecture)

- Reuse the current flow in [`app/api/upload/route.ts`](app/api/upload/route.ts):

1) parse uploaded file → 2) chunk → 3) embed → 4) store in local index.

- Add a PDF extractor that returns **per-page text**, using:
  - **PDF text extraction** for selectable-text pages
  - **OCR fallback** for scanned/image pages
- Persist `pageNumber` on each stored chunk; include it in the `x-rag-sources-b64` header and render it in the UI.

## Data flow

```mermaid
sequenceDiagram
  participant UI as UI
  participant UploadAPI as UploadAPI
  participant PdfExtractor as PdfExtractor
  participant Embed as Embedder
  participant Index as RagIndex
  participant ChatAPI as ChatAPI

  UI->>UploadAPI: POST /api/upload (multipart files)
  UploadAPI->>PdfExtractor: if .pdf => extractPages(buffer)
  PdfExtractor-->>UploadAPI: [{pageNumber,text,ocrUsed}]
  UploadAPI->>Embed: embedTexts(chunks)
  Embed-->>UploadAPI: embeddings[]
  UploadAPI->>Index: upsertDocument(chunks+pageNumber)
  UI->>ChatAPI: POST /api/chat (messages)
  ChatAPI->>Index: loadIndex()
  ChatAPI->>Embed: embedText(query)
  ChatAPI->>ChatAPI: retrieveTopK()
  ChatAPI-->>UI: stream + x-rag-sources-b64 (includes pageNumber)
```

## Implementation steps

### 1) Add PDF extraction module (text + OCR fallback)

- Create [`src/rag/pdf.ts`](src/rag/pdf.ts) implementing:
  - `extractPdfPages(buf: Uint8Array, opts)` → returns per-page text
  - For each page:
    - Try `pdfjs-dist` `page.getTextContent()` and normalize whitespace
    - If extracted text is below a threshold (e.g. < 30 chars), render page to bitmap (via `@napi-rs/canvas`) and OCR it with `tesseract.js`
  - Add safety limits:
    - `maxPages` (default e.g. 50)
    - `maxBytes` (default e.g. 25MB)
    - `ocrConcurrency` (default 1–2)
    - `ocrLang` (default `eng`)

### 2) Extend RAG chunk/source types to carry page numbers

- Update [`src/rag/types.ts`](src/rag/types.ts):
  - Add optional `pageNumber?: number` to `RagChunk`
  - Add optional `pageNumber?: number` to `RagSource`
- Keep `RagIndex.version` as `1` to remain backward compatible; older indexes just won’t have `pageNumber`.

### 3) Store page numbers during ingestion

- Update [`src/rag/index.ts`](src/rag/index.ts) `upsertDocument(...)` input to allow `pageNumber?: number` per chunk and persist it onto stored `RagChunk`.

### 4) Include page numbers in retrieval results

- Update [`src/rag/retrieve.ts`](src/rag/retrieve.ts) to pass through `pageNumber` into `RagSource`.

### 5) Enable PDF uploads in the API

- Update [`app/api/upload/route.ts`](app/api/upload/route.ts):
  - Allow `.pdf` in `ALLOWED_EXTENSIONS`
  - Detect PDF by extension (and optionally MIME type)
  - For PDFs:
    - `extractPdfPages()`
    - chunk per page (so citations stay correct):
      - for each page’s text, run `chunkText(pageText, ...)`
      - assign each produced chunk `pageNumber`
- Preserve existing behavior for text-based files.

### 6) Show page citations in the chat UI

- Update [`app/api/chat/route.ts`](app/api/chat/route.ts):
  - Include `pageNumber` in `buildContext()` output (e.g. `filename p.12`)
- Update [`app/page.tsx`](app/page.tsx):
  - Extend the local `RagSource` type to include `pageNumber?: number`
  - Render page number next to filename in the “Sources” list
  - Update upload hint text to include `.pdf`
  - Add `<input accept="...">` to include PDFs

### 7) Add dependencies

- Add runtime deps (via **pnpm**):
  - `pdfjs-dist`
  - `tesseract.js`
  - `@napi-rs/canvas`
  - (optional) `p-limit` for OCR concurrency

### 8) Basic verification

- Upload:
  - a text PDF (should extract without OCR)
  - a scanned PDF (should OCR)
- Ask a question that should be answered from a specific page and confirm:
  - answer is grounded
  - Sources show the correct `p.N`.

## Notes / constraints

- OCR is CPU-heavy; uploads of large scanned PDFs can be slow. The plan includes hard limits and conservative concurrency to keep the server responsive.
- If you deploy to serverless platforms, OCR + native rendering may require additional tuning; local Node runtime should work well.