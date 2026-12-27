import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidVideoId } from "@/lib/youtube";
import type { Json } from "@/types/supabase";
import { createTranscriptLineId, ensureTranscriptLineIds } from "@/lib/transcriptLines";
import { isLanguage, isLearningLanguage, type Language, type LearningLanguage } from "@/types/game";

const MAX_TEXT_LENGTH = 500;

function isJsonObject(value: Json | undefined): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cachedTranslation(line: Json | undefined, targetLang: Language): string | null {
  if (!isJsonObject(line) || !isJsonObject(line.translations)) return null;
  const translation = line.translations[targetLang];
  return typeof translation === "string" && translation.trim() ? translation : null;
}

function matchingLineIndex(lines: Json[], text: string, preferredIndex: number | null): number | null {
  if (preferredIndex !== null && isJsonObject(lines[preferredIndex]) && lines[preferredIndex].text === text) return preferredIndex;
  const matches = lines.flatMap((line, index) => isJsonObject(line) && line.text === text ? [index] : []);
  if (!matches.length) return null;
  if (preferredIndex === null) return matches[0];
  return matches.sort((a, b) => Math.abs(a - preferredIndex) - Math.abs(b - preferredIndex))[0];
}

function safeDatabaseFailureReason(error: { message?: string }): string {
  return error.message?.toLowerCase().includes("invalid api key")
    ? "invalid_api_key"
    : error.message?.toLowerCase().includes("fetch failed")
      ? "network_error"
      : "unknown";
}

function logDatabaseError(operation: string, error: { code?: string; status?: number; message?: string }) {
  console.error("[translate] Supabase request failed", {
    operation,
    code: error.code ?? "unknown",
    status: error.status ?? null,
    errorType: error instanceof Error ? error.name : "SupabaseError",
    reason: safeDatabaseFailureReason(error),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const input = (body ?? {}) as {
    text?: unknown;
    targetLang?: unknown;
    sourceLang?: unknown;
    videoId?: unknown;
    lineIndex?: unknown;
  };
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (!text || text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  if (!isLanguage(input.targetLang)) {
    return NextResponse.json({ error: "unsupported_language" }, { status: 400 });
  }
  if (input.sourceLang !== undefined && !isLearningLanguage(input.sourceLang)) {
    return NextResponse.json({ error: "unsupported_language" }, { status: 400 });
  }

  const targetLang = input.targetLang;
  let sourceLang: LearningLanguage = input.sourceLang ?? "en";
  const hasVideoId = input.videoId !== undefined;
  const hasLineIndex = input.lineIndex !== undefined;
  if (
    (hasLineIndex && !hasVideoId) ||
    (hasVideoId && (typeof input.videoId !== "string" || !isValidVideoId(input.videoId))) ||
    (hasLineIndex && (!Number.isInteger(input.lineIndex) || (input.lineIndex as number) < 0))
  ) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const videoId = hasVideoId ? input.videoId as string : null;
  const requestedLineIndex = hasLineIndex ? input.lineIndex as number : null;
  let lineIndex: number | null = null;
  let transcriptId: string | null = null;
  let transcriptRowsFound = false;
  let cacheStored = false;
  const admin = createSupabaseAdminClient();
  if (!admin && videoId) console.warn("[translate] Transcript cache is unavailable because Supabase admin access is not configured");
  if (admin && videoId) {
    try {
      const { data: song, error: songError } = await admin
        .from("songs")
        .select("id,language")
        .eq("youtube_id", videoId)
        .maybeSingle();
      if (songError) {
        logDatabaseError("song_lookup", songError);
      } else if (song && isLearningLanguage(song.language)) {
        sourceLang = song.language;
      }
      const byVideo = await admin
        .from("transcripts")
        .select("id,lines_json")
        .eq("video_id", videoId);
      if (byVideo.error) logDatabaseError("transcript_video_lookup", byVideo.error);
      const candidates = [...(byVideo.data ?? [])];
      if (song && !songError) {
        const bySong = await admin
          .from("transcripts")
          .select("id,lines_json")
          .eq("song_id", song.id);
        if (bySong.error) logDatabaseError("transcript_song_lookup", bySong.error);
        for (const transcript of bySong.data ?? []) {
          if (!candidates.some((candidate) => candidate.id === transcript.id)) candidates.push(transcript);
        }
      }
      transcriptRowsFound = candidates.length > 0;
      let firstMatchingTranscript: { id: string; lineIndex: number } | null = null;
      for (const transcript of candidates) {
        if (!Array.isArray(transcript.lines_json)) continue;
        const matchIndex = matchingLineIndex(transcript.lines_json, text, requestedLineIndex);
        if (matchIndex === null) continue;
        const cached = cachedTranslation(transcript.lines_json[matchIndex], targetLang);
        if (cached) return NextResponse.json({ translation: cached, cached: true });
        firstMatchingTranscript ??= { id: transcript.id, lineIndex: matchIndex };
      }
      transcriptId = firstMatchingTranscript?.id ?? candidates.find((candidate) => Array.isArray(candidate.lines_json))?.id ?? null;
      lineIndex = firstMatchingTranscript?.lineIndex ?? null;
    } catch (error) {
      console.error("[translate] Transcript cache lookup threw", {
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }

  let translation: string;
  if (sourceLang === targetLang) {
    translation = text;
  } else {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.searchParams.set("q", text);
    url.searchParams.set("langpair", `${sourceLang}|${targetLang}`);

    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
      const result: unknown = await response.json();
      const providerResult = typeof result === "object" && result !== null
        ? result as { responseData?: unknown; responseStatus?: unknown }
        : null;
      const responseData = providerResult?.responseData;
      const translatedText = typeof responseData === "object" && responseData !== null
        ? (responseData as { translatedText?: unknown }).translatedText
        : null;
      if (!response.ok || providerResult?.responseStatus !== 200 || typeof translatedText !== "string" || !translatedText.trim()) {
        console.error("[translate] Provider returned an invalid response", { status: response.status });
        return NextResponse.json({ error: "translation_unavailable" }, { status: 502 });
      }
      translation = translatedText.trim();
    } catch (error) {
      console.error("[translate] Provider request failed", {
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
      return NextResponse.json({ error: "translation_unavailable" }, { status: 502 });
    }
  }

  if (admin && transcriptId) {
    try {
      const { data: transcript, error } = await admin
        .from("transcripts")
        .select("id,lines_json")
        .eq("id", transcriptId)
        .maybeSingle();
      if (error) {
        logDatabaseError("transcript_save_lookup", error);
      } else if (transcript && Array.isArray(transcript.lines_json)) {
        const lines = ensureTranscriptLineIds(transcript.lines_json);
        const line = lineIndex === null ? undefined : lines[lineIndex];
        if (lineIndex === null) {
          // Collection snippets can combine several caption rows into one phrase.
          // Keep the phrase as its own cache entry in the existing transcript.
          lines.push({ id: createTranscriptLineId(), text, start: 0, duration: 0, translations: { [targetLang]: translation } });
          const { data: saved, error: saveError } = await admin.from("transcripts")
            .update({ lines_json: lines }).eq("id", transcript.id).select("id").maybeSingle();
          if (saveError || !saved) logDatabaseError("transcript_translation_append", saveError ?? {});
          else cacheStored = true;
        } else if (isJsonObject(line) && line.text === text) {
          const cached = cachedTranslation(line, targetLang);
          if (cached) return NextResponse.json({ translation: cached, cached: true });
          const translations = isJsonObject(line.translations) ? line.translations : {};
          lines[lineIndex] = { ...line, translations: { ...translations, [targetLang]: translation } };
          const { data: saved, error: saveError } = await admin
            .from("transcripts")
            .update({ lines_json: lines })
            .eq("id", transcript.id)
            .select("id")
            .maybeSingle();
          if (saveError || !saved) {
            logDatabaseError("transcript_translation_save", saveError ?? {});
          } else {
            cacheStored = true;
          }
        }
      }
    } catch (error) {
      console.error("[translate] Transcript cache save threw", {
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
    }
  } else if (admin && videoId && !transcriptRowsFound) {
    const cacheLineIndex = requestedLineIndex ?? 0;
    if (cacheLineIndex <= 10_000) {
      const sparseLines: Json[] = Array.from({ length: cacheLineIndex + 1 }, () => ({ id: createTranscriptLineId(), text: "", start: 0, duration: 0 }));
      sparseLines[cacheLineIndex] = { text, start: 0, duration: 0, translations: { [targetLang]: translation } };
      const { error: insertError } = await admin.from("transcripts").insert({
        video_id: videoId,
        language: sourceLang,
        lines_json: ensureTranscriptLineIds(sparseLines),
        verified: false,
        is_verified: false,
      });
      if (insertError) {
        logDatabaseError("uncatalogued_translation_cache_insert", insertError);
      } else {
        cacheStored = true;
      }
    } else {
      console.warn("[translate] Translation cache skipped because the line index exceeds the cache limit");
    }
  } else if (videoId) {
    console.warn("[translate] Translation was not cached because no matching transcript line was found", {
      hasTranscript: Boolean(transcriptId),
      hasLineIndex: lineIndex !== null,
    });
  }

  return NextResponse.json({ translation, cached: false, stored: cacheStored });
}
