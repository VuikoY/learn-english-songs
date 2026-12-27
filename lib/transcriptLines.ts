import type { Json } from "@/types/supabase";

export function createTranscriptLineId(): string {
  return `l_${globalThis.crypto.randomUUID().replaceAll("-", "")}`;
}

export function ensureTranscriptLineIds(value: unknown): Json[] {
  if (!Array.isArray(value)) return [];
  const seenIds = new Set<string>();
  return value.map((entry) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return entry as Json;
    const record = entry as Record<string, unknown>;
    const candidateId = typeof record.id === "string" && record.id.trim()
      ? record.id
      : createTranscriptLineId();
    const id = seenIds.has(candidateId) ? createTranscriptLineId() : candidateId;
    seenIds.add(id);
    return { ...record, id } as Json;
  });
}

export function preserveTranscriptLineIds(value: unknown, previousValue: unknown): Json[] {
  if (!Array.isArray(value)) return [];
  const previousLines = Array.isArray(previousValue) ? previousValue : [];
  const usedIndexes = new Set<number>();
  const lines = value.map((entry) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return entry as Json;
    const record = entry as Record<string, unknown>;
    const text = typeof record.text === "string" ? record.text.trim() : null;
    const previousMatches = text === null ? [] : previousLines.flatMap((candidate, index) => {
      if (
        usedIndexes.has(index) ||
        typeof candidate !== "object" || candidate === null || Array.isArray(candidate) ||
        !("text" in candidate) || candidate.text !== text ||
        !("id" in candidate) || typeof candidate.id !== "string" ||
        !("start" in candidate) || typeof candidate.start !== "number"
      ) return [];
      return [{ index, id: candidate.id, start: candidate.start }];
    }).sort((left, right) => Math.abs(left.start - (typeof record.start === "number" ? record.start : 0)) -
      Math.abs(right.start - (typeof record.start === "number" ? record.start : 0)));
    const match = previousMatches[0];
    if (match) usedIndexes.add(match.index);
    const id = typeof record.id === "string" && record.id.trim()
      ? record.id
      : match?.id;
    const previousLine = match ? previousLines[match.index] : null;
    const translations = record.translations !== undefined
      ? record.translations
      : typeof previousLine === "object" && previousLine !== null && !Array.isArray(previousLine) &&
        "translations" in previousLine ? previousLine.translations : undefined;
    return {
      ...record,
      ...(id ? { id } : {}),
      ...(translations === undefined ? {} : { translations }),
    } as Json;
  });
  return ensureTranscriptLineIds(lines);
}

export function transcriptLineIndex(value: unknown, lineId: string): number {
  if (!Array.isArray(value)) return -1;
  return value.findIndex((line) =>
    typeof line === "object" && line !== null && !Array.isArray(line) &&
    "id" in line && line.id === lineId,
  );
}
