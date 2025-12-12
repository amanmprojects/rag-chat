"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MarkdownRenderer } from "./components/MarkdownRenderer";

type RagDoc = {
  id: string;
  filename: string;
  uploadedAt: number;
  bytes: number;
  chunkCount: number;
};

type RagSource = {
  filename: string;
  chunkId: string;
  excerpt: string;
  score: number;
};

type ChatMsg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: RagSource[];
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return "-";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

function decodeSourcesB64(b64: string | null): RagSource[] {
  if (!b64) return [];
  try {
    const json = atob(b64);
    const parsed = JSON.parse(json) as RagSource[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function Home() {
  const [docs, setDocs] = useState<RagDoc[]>([]);
  const [totalChunks, setTotalChunks] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [expandedSources, setExpandedSources] = useState<Set<string>>(new Set());

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const hasDocs = docs.length > 0;

  const refreshIndex = useCallback(async () => {
    const res = await fetch("/api/upload", { method: "GET" });
    if (!res.ok) return;
    const data = (await res.json()) as { docs: RagDoc[]; totalChunks: number };
    setDocs(data.docs ?? []);
    setTotalChunks(data.totalChunks ?? 0);
  }, []);

  useEffect(() => {
    refreshIndex().catch(() => {});
  }, [refreshIndex]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streaming]);

  const onUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setError(null);
      setUploading(true);
      try {
        const form = new FormData();
        for (const f of Array.from(files)) form.append("files", f);
        const res = await fetch("/api/upload", { method: "POST", body: form });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError((data as any)?.error ?? "Upload failed.");
          return;
        }
        setDocs((data as any)?.docs ?? []);
        setTotalChunks((data as any)?.totalChunks ?? 0);
      } finally {
        setUploading(false);
      }
    },
    [setDocs],
  );

  const onClear = useCallback(async () => {
    setError(null);
    setClearing(true);
    try {
      const res = await fetch("/api/upload", { method: "DELETE" });
      if (!res.ok) {
        setError("Failed to clear index.");
        return;
      }
      const data = (await res.json()) as { docs: RagDoc[]; totalChunks: number };
      setDocs(data.docs ?? []);
      setTotalChunks(data.totalChunks ?? 0);
    } finally {
      setClearing(false);
    }
  }, []);

  const onDeleteFile = useCallback(
    async (filename: string) => {
      setError(null);
      setDeleting((prev) => new Set(prev).add(filename));
      try {
        const res = await fetch(`/api/upload?filename=${encodeURIComponent(filename)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          setError("Failed to delete file.");
          return;
        }
        const data = (await res.json()) as { docs: RagDoc[]; totalChunks: number };
        setDocs(data.docs ?? []);
        setTotalChunks(data.totalChunks ?? 0);
      } finally {
        setDeleting((prev) => {
          const next = new Set(prev);
          next.delete(filename);
          return next;
        });
      }
    },
    [],
  );

  const docLabel = useMemo(() => {
    const count = docs.length;
    return `${count} doc${count === 1 ? "" : "s"} • ${totalChunks} chunk${
      totalChunks === 1 ? "" : "s"
    }`;
  }, [docs.length, totalChunks]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming) return;

    setError(null);
    setInput("");

    const userMsg: ChatMsg = { id: makeId(), role: "user", content: text };
    const assistantMsg: ChatMsg = { id: makeId(), role: "assistant", content: "" };

    const nextMessages = [...messages, userMsg, assistantMsg];
    setMessages(nextMessages);

    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;

    setStreaming(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
        signal: abort.signal,
      });

      if (!res.ok || !res.body) {
        const msg = await res.text().catch(() => "");
        throw new Error(msg || "Chat request failed.");
      }

      const sources = decodeSourcesB64(res.headers.get("x-rag-sources-b64"));
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMsg.id ? { ...m, sources } : m)),
      );

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (!chunk) continue;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsg.id ? { ...m, content: m.content + chunk } : m,
          ),
        );
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Chat failed.";
      setError(msg);
    } finally {
      setStreaming(false);
    }
  }, [input, messages, streaming]);

  const onDrop = useCallback(
    (ev: React.DragEvent) => {
      ev.preventDefault();
      const dt = ev.dataTransfer;
      if (dt?.files?.length) onUploadFiles(dt.files).catch(() => {});
    },
    [onUploadFiles],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        sendMessage().catch(() => {});
      }
    },
    [sendMessage],
  );

  const toggleSources = useCallback((messageId: string) => {
    setExpandedSources((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });
  }, []);

  return (
    <div className="h-screen overflow-hidden bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <div className="flex h-full w-full gap-4 px-4 py-4 md:gap-6 md:px-8 md:py-6 2xl:px-12">
        <aside className="hidden w-[22rem] flex-none flex-col rounded-2xl border border-zinc-200 bg-white/80 p-4 shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/70 md:flex">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">RAG Chat</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                LM Studio • local index
              </div>
            </div>
            <button
              type="button"
              onClick={() => refreshIndex().catch(() => {})}
              className="rounded-lg border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800"
            >
              Refresh
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">{docLabel}</div>
            <button
              type="button"
              onClick={() => onClear().catch(() => {})}
              disabled={!hasDocs || clearing}
              className="rounded-lg border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:hover:bg-zinc-800"
            >
              {clearing ? "Clearing…" : "Clear"}
            </button>
          </div>

          <div
            onDrop={onDrop}
            onDragOver={(e) => e.preventDefault()}
            className="mt-4 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <div className="font-medium">Upload docs</div>
            <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Drag & drop (.txt .md .csv .log .json .yml) or choose files.
            </div>
            <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-white">
              <input
                type="file"
                className="hidden"
                multiple
                onChange={(e) => {
                  if (e.target.files?.length) onUploadFiles(e.target.files).catch(() => {});
                  e.currentTarget.value = "";
                }}
              />
              {uploading ? "Uploading…" : "Choose files"}
            </label>
          </div>

          <div className="mt-4 flex-1 overflow-auto scrollbar">
            <div className="mb-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Documents
            </div>
            {docs.length === 0 ? (
              <div className="rounded-lg border border-zinc-200 bg-white p-3 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                No documents yet.
              </div>
            ) : (
              <ul className="space-y-2">
                {docs.map((d) => (
                  <li
                    key={d.id}
                    className="rounded-lg border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{d.filename}</div>
                        <div className="mt-1 flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                          <span>{formatBytes(d.bytes)}</span>
                          <span>{d.chunkCount} chunks</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteFile(d.filename).catch(() => {})}
                        disabled={deleting.has(d.filename)}
                        className="ml-2 flex-shrink-0 rounded-lg border border-zinc-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-zinc-800 dark:text-red-400 dark:hover:bg-red-950/30"
                        title="Delete file"
                      >
                        {deleting.has(d.filename) ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        <main className="min-h-0 flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white/80 shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/70">
          <header className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Chat</div>
              <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                Ask questions grounded in your uploaded documents.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setStreaming(false);
                }}
                disabled={!streaming}
                className="rounded-lg border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:hover:bg-zinc-800"
              >
                Stop
              </button>
              <button
                type="button"
                onClick={() => setMessages([])}
                className="rounded-lg border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800"
              >
                Clear chat
              </button>
            </div>
          </header>

          <div className="flex-1 overflow-auto px-5 py-5 scrollbar">
            {messages.length === 0 ? (
              <div className="w-full">
                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                    <div className="font-medium">Get started</div>
                    <ul className="mt-2 list-disc pl-5 text-sm">
                      <li>Upload a README, notes, or logs in the left panel</li>
                      <li>Ask: “Summarize the key points” or “What does it say about X?”</li>
                    </ul>
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="font-medium">Tips</div>
                    <ul className="mt-2 list-disc pl-5 text-sm text-zinc-700 dark:text-zinc-200">
                      <li>Use Ctrl/⌘ + Enter to send</li>
                      <li>Open “Sources” on answers to see the exact chunks used</li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex w-full flex-col gap-3">
                {messages.map((m) => (
                  <div key={m.id} className="flex w-full">
                    <div
                      className={
                        m.role === "user"
                          ? "ml-auto w-full max-w-[92%] rounded-2xl bg-zinc-900 px-4 py-3 text-sm text-white shadow-sm dark:bg-zinc-50 dark:text-zinc-900 lg:max-w-[75%]"
                          : "mr-auto w-full max-w-[92%] rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm shadow-sm dark:border-zinc-800 dark:bg-zinc-900 lg:max-w-[75%]"
                      }
                    >
                      {m.role === "assistant" ? (
                        m.content ? (
                          <MarkdownRenderer content={m.content} />
                        ) : streaming ? (
                          <div className="text-zinc-500">…</div>
                        ) : null
                      ) : (
                        <div className="whitespace-pre-wrap leading-6">{m.content}</div>
                      )}
                      {m.role === "assistant" && m.sources && m.sources.length > 0 ? (
                        <div className="mt-3 border-t border-zinc-200 pt-3 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
                          <button
                            type="button"
                            onClick={() => toggleSources(m.id)}
                            className="transition-colors flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            <span>Sources ({m.sources.length})</span>
                            <svg
                              className={`h-4 w-4 transition-transform ${
                                expandedSources.has(m.id) ? "rotate-180" : ""
                              }`}
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M19 9l-7 7-7-7"
                              />
                            </svg>
                          </button>
                          {expandedSources.has(m.id) && (
                            <ul className="mt-2 space-y-2">
                              {m.sources.map((s, idx) => (
                                <li
                                  key={s.chunkId}
                                  className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950"
                                >
                                  <div className="mb-2 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-200 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                                        {idx + 1}
                                      </span>
                                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                        {s.filename}
                                      </span>
                                    </div>
                                    {s.score !== undefined && (
                                      <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                                        {(s.score * 100).toFixed(0)}%
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-2 whitespace-pre-wrap break-words rounded-md bg-white p-2.5 text-xs leading-relaxed text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
                                    {s.excerpt}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {error ? (
            <div className="border-t border-zinc-200 bg-red-50 px-4 py-2 text-sm text-red-800 dark:border-zinc-800 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          ) : null}

          <footer className="border-t border-zinc-200 bg-white/70 p-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex w-full flex-col gap-3 md:flex-row md:items-end">
              <div className="flex-1">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKeyDown}
                  placeholder={
                    hasDocs
                      ? "Ask a question… (Ctrl/⌘ + Enter to send)"
                      : "Upload a document first, then ask a question…"
                  }
                  className="min-h-[72px] w-full resize-none rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:focus:ring-zinc-700"
                />
                <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {streaming ? "Streaming…" : "Tip: Ctrl/⌘ + Enter to send"}
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => sendMessage().catch(() => {})}
                  disabled={!input.trim() || streaming}
                  className="h-10 rounded-xl bg-zinc-900 px-5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-white"
                >
                  Send
                </button>
              </div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
