export type WordCollectionRef = {
  video_id: string;
  line_id: string;
};

const VIDEO_ID_PATTERN = /^[\w-]{11}$/u;

export function parseWordCollectionRefs(value: unknown): WordCollectionRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (
      typeof entry !== "object" || entry === null || Array.isArray(entry) ||
      !("video_id" in entry) || typeof entry.video_id !== "string" ||
      !("line_id" in entry) || typeof entry.line_id !== "string" || !entry.line_id
    ) return [];
    return [{ video_id: entry.video_id, line_id: entry.line_id }];
  });
}

export function wordCollectionItemId(ref: WordCollectionRef): string {
  return `${ref.video_id}:${encodeURIComponent(ref.line_id)}`;
}

export function parseWordCollectionItemId(value: unknown): WordCollectionRef | null {
  if (typeof value !== "string") return null;
  const separator = value.indexOf(":");
  if (separator < 0) return null;
  const videoId = value.slice(0, separator);
  if (!VIDEO_ID_PATTERN.test(videoId)) return null;
  try {
    const lineId = decodeURIComponent(value.slice(separator + 1));
    return lineId ? { video_id: videoId, line_id: lineId } : null;
  } catch {
    return null;
  }
}
