import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";
import type { LyricLine } from "@/lib/types";

export async function GET() {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });

  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError) {
    console.error("[api/my-mistakes/transcript-matches] Authentication lookup failed", { code: authError.code });
    return NextResponse.json({ error: "AUTH_LOOKUP_FAILED" }, { status: 500 });
  }
  if (!user || user.is_anonymous) {
    return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  }

  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const { sourceLanguage } = getInitialLanguages({
    settingsCookie: cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value,
    uiLanguageCookie: cookieStore.get(UI_LANGUAGE_COOKIE)?.value,
    acceptLanguage: requestHeaders.get("accept-language") ?? undefined,
  });

  const { data: mistakes, error: mistakesError } = await db
    .from("user_mistakes")
    .select("id,video_id,line_id,correct_streak,next_review_at")
    .eq("user_id", user.id)
    .order("next_review_at", { ascending: true });

  if (mistakesError) {
    console.error("[api/my-mistakes/transcript-matches] Could not load mistake rows", { code: mistakesError.code });
    return NextResponse.json({ error: "MISTAKE_ROWS_LOOKUP_FAILED" }, { status: 500 });
  }

  const videoIds = [...new Set(mistakes.map((mistake) => mistake.video_id))];
  if (videoIds.length === 0) {
    return NextResponse.json(
      { sourceLanguage, totalRows: 0, matchedRows: 0, unmatchedRows: 0, rows: [] },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const { data: transcripts, error: transcriptsError } = await db
    .from("transcripts")
    .select("video_id,lines_json")
    .in("video_id", videoIds)
    .eq("language", sourceLanguage);

  if (transcriptsError) {
    console.error("[api/my-mistakes/transcript-matches] Could not load transcripts", { code: transcriptsError.code });
    return NextResponse.json({ error: "TRANSCRIPT_LOOKUP_FAILED" }, { status: 500 });
  }

  const transcriptsByVideoId = new Map<string, LyricLine[]>();
  for (const transcript of transcripts) {
    if (!transcript.video_id || !Array.isArray(transcript.lines_json)) continue;
    transcriptsByVideoId.set(transcript.video_id, transcript.lines_json as unknown as LyricLine[]);
  }

  const rows = mistakes.map((mistake) => {
    const lines = transcriptsByVideoId.get(mistake.video_id);
    const lineIndex = lines?.findIndex((line) => line.id === mistake.line_id) ?? -1;
    const line = lineIndex >= 0 ? lines?.[lineIndex] : undefined;

    return {
      ...mistake,
      transcriptStatus: !lines ? "missing_transcript" : line ? "matched" : "missing_line_id",
      lineIndex: line ? lineIndex : null,
      lineText: typeof line?.text === "string" ? line.text : null,
    };
  });
  const matchedRows = rows.filter((row) => row.transcriptStatus === "matched").length;

  return NextResponse.json(
    {
      sourceLanguage,
      totalRows: rows.length,
      matchedRows,
      unmatchedRows: rows.length - matchedRows,
      rows,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
