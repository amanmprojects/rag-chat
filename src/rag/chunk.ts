export type Chunk = { text: string; start: number; end: number; chunkIndex: number };

export function chunkText(
  input: string,
  opts?: {
    chunkSize?: number;
    overlap?: number;
    minChunkSize?: number;
    maxChunks?: number;
  },
): Chunk[] {
  const text = input.replace(/\r\n/g, "\n");
  const chunkSize = opts?.chunkSize ?? 4000;
  const overlap = Math.min(opts?.overlap ?? 400, Math.max(0, chunkSize - 1));
  const minChunkSize = opts?.minChunkSize ?? 200;
  const maxChunks = opts?.maxChunks ?? 2000;

  if (!text.trim()) return [];

  const chunks: Chunk[] = [];
  let start = 0;
  let chunkIndex = 0;

  while (start < text.length) {
    if (chunks.length >= maxChunks) break;
    const end = Math.min(text.length, start + chunkSize);
    const slice = text.slice(start, end);

    // Try to end on a boundary for nicer excerpts (prefer newline, then sentence punctuation).
    let boundaryEnd = end;
    const minWithinSlice = Math.min(slice.length, Math.max(0, minChunkSize));
    if (slice.length > minWithinSlice) {
      const searchFrom = slice.length;

      const newlineIdx = slice.lastIndexOf("\n", searchFrom);
      if (newlineIdx >= minWithinSlice) {
        boundaryEnd = start + newlineIdx + 1;
      } else {
        // Look for ". ", "? ", "! " near the end of the slice.
        const punct = [". ", "? ", "! "];
        let best = -1;
        for (const p of punct) {
          const idx = slice.lastIndexOf(p, searchFrom);
          if (idx >= minWithinSlice && idx > best) best = idx + p.length;
        }
        if (best >= minWithinSlice) boundaryEnd = start + best;
      }
    }

    // Ensure we always progress; otherwise we can loop forever on weird inputs.
    if (boundaryEnd <= start) boundaryEnd = Math.min(text.length, start + chunkSize);
    if (boundaryEnd <= start) break;

    const finalText = text.slice(start, boundaryEnd).trim();
    if (finalText.length >= minChunkSize) {
      chunks.push({
        text: finalText,
        start,
        end: boundaryEnd,
        chunkIndex,
      });
      chunkIndex += 1;
    }

    if (boundaryEnd >= text.length) break;
    let nextStart = Math.max(0, boundaryEnd - overlap);
    if (nextStart <= start) nextStart = boundaryEnd; // drop overlap to guarantee progress
    if (nextStart <= start) nextStart = start + 1;
    start = nextStart;
  }

  return chunks;
}


