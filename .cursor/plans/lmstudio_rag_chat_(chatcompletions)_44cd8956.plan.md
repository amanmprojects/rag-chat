---
name: LMStudio RAG Chat (ChatCompletions)
overview: Build a polished Next.js (React) full-stack RAG chat app. Users upload text files; we chunk+embed them via LM Studio OpenAI-like /v1/embeddings using text-embedding-embeddinggemma-300m-qat, retrieve top chunks, and stream chat completions from google/gemma-3-1b.
todos:
  - id: nextjs-setup
    content: Scaffold Next.js (TS) app with Tailwind and base UI styling.
    status: in_progress
  - id: lmstudio-provider
    content: Configure Vercel AI SDK OpenAI-compatible provider for LM Studio (base URL http://127.0.0.1:1234/v1, chat model google/gemma-3-1b, embed model text-embedding-embeddinggemma-300m-qat).
    status: pending
    dependencies:
      - nextjs-setup
  - id: rag-indexing
    content: Implement chunking, embeddings calls to /v1/embeddings, and on-disk JSON RAG index with metadata.
    status: pending
    dependencies:
      - lmstudio-provider
  - id: rag-chat-route
    content: "Implement /api/chat: query embedding, cosine topK retrieval, prompt construction, and streaming /v1/chat/completions responses with citations."
    status: pending
    dependencies:
      - rag-indexing
  - id: frontend-ui
    content: Build upload dropzone, document list sidebar, and chat UI with streaming + sources display.
    status: pending
    dependencies:
      - rag-chat-route
---

# Basic RAG Chat (LM Studio OpenAI-like)

## Fixed integration details (from your LM Studio setup)

- **Base URL**: `http://127.0.0.1:1234/v1`
- **Chat endpoint**: `/v1/chat/completions`
  - Model: `google/gemma-3-1b`
  - Uses OpenAI-like `messages: [{role, content}]`
  - LM Studio supports `max_tokens: -1` (we will default to that unless overridden)
  - Streaming: use `stream: true` for the UI
- **Embeddings endpoint**: `/v1/embeddings`
  - Model: `text-embedding-embeddinggemma-300m-qat`
  - Uses OpenAI-like `{ model, input }`
```mermaid
flowchart LR
  User-->UI
  UI-->UploadRoute
  UI-->ChatRoute
  UploadRoute-->Chunker
  Chunker-->EmbeddingsAPI
  EmbeddingsAPI-->RagIndex
  ChatRoute-->QueryEmbeddings
  QueryEmbeddings-->Retriever
  Retriever-->PromptBuilder
  PromptBuilder-->ChatCompletionsAPI
  ChatCompletionsAPI-->UI
```


## Architecture

- **Single app**: Next.js (React) full-stack (App Router) with Route Handlers.
- **AI SDK**: Vercel AI SDK with an OpenAI-compatible provider pointing at LM Studio.
- **RAG store**: local on-disk index (JSON) + in-memory cache.

## Key user flows

- **Upload docs**: drag/drop text-like files (`.txt/.md/.csv/.log/.json`, etc.) → server reads as UTF-8 (best-effort) → chunks text → calls `/v1/embeddings` → stores vectors + metadata.
- **Chat**: embed query → cosine top-K retrieval → prompt with grounded context + filenames → call `/v1/chat/completions` with streaming → UI renders response + “Sources”.

## Repo structure (proposed)

- Frontend + backend:
  - [`app/page.tsx`](app/page.tsx)
  - [`app/api/upload/route.ts`](app/api/upload/route.ts)
  - [`app/api/chat/route.ts`](app/api/chat/route.ts)
- RAG utilities:
  - [`src/rag/chunk.ts`](src/rag/chunk.ts)
  - [`src/rag/index.ts`](src/rag/index.ts)
  - [`src/rag/retrieve.ts`](src/rag/retrieve.ts)
- LM Studio client glue:
  - [`src/ai/lmstudio.ts`](src/ai/lmstudio.ts) (OpenAI-like base URL + models)

## Configuration

- `.env.example`:
  - `LMSTUDIO_BASE_URL=http://127.0.0.1:1234/v1`
  - `LMSTUDIO_CHAT_MODEL=google/gemma-3-1b`
  - `LMSTUDIO_EMBED_MODEL=text-embedding-embeddinggemma-300m-qat`
  - `RAG_INDEX_PATH=.rag/index.json`

## UI/UX (good-looking)

- Tailwind + modern component styling:
  - Sidebar: uploaded docs list, counts, clear index.
  - Main: chat transcript with streaming indicator.
  - Each assistant message includes a compact **Sources** section (filename + excerpt).
  - Upload dropzone with progress + validation.

## Implementation steps

1. Scaffold Next.js TS app with Tailwind and base styling.
2. Configure Vercel AI SDK OpenAI-compatible provider for LM Studio (base URL + models).
3. Implement upload ingest: parse files → chunk → embed → store/update local index.
4. Implement chat route: query embed → retrieve topK → prompt building → stream chat completions + citations.
5. Build frontend chat + upload UI and wire to routes.
6. Document local run steps (LM Studio server enabled, models loaded).

## Acceptance criteria

- Upload multiple files; see them in the sidebar.
- Ask questions; responses stream and reference uploaded sources.
- Runs locally on Windows with LM Studio at `127.0.0.1:1234`.