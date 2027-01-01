import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import type { Metadata } from "next";
import UnknownWordsReview, { type UnknownWordReviewPhrase } from "@/app/unknown-words/UnknownWordsReview";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DICTIONARY } from "@/lib/i18n/dictionary";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";
import { maskUnknownWord } from "@/lib/game/unknownWordText";
import type { LyricLine } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const requestHeaders = await headers();
  const settings = getInitialLanguages({
    settingsCookie: cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value,
    uiLanguageCookie: cookieStore.get(UI_LANGUAGE_COOKIE)?.value,
    acceptLanguage: requestHeaders.get("accept-language") ?? undefined,
  });
  const dictionary = DICTIONARY[settings.uiLanguage];
  return {
    title: dictionary["unknownWords.title"],
    description: dictionary["unknownWords.description"],
  };
}

export default async function UnknownWordsPage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/auth");

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user || user.is_anonymous) redirect("/auth");

  const cookieStore = await cookies();
  const settings = getInitialLanguages({
    settingsCookie: cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value,
    uiLanguageCookie: cookieStore.get(UI_LANGUAGE_COOKIE)?.value,
  });
  const { data: unknownWords, error: wordsError } = await supabase
    .from("user_unknown_words")
    .select("video_id,line_id,words,correct_streak,next_review_at")
    .eq("user_id", user.id)
    .lte("next_review_at", new Date().toISOString())
    .order("next_review_at", { ascending: true });

  if (wordsError) {
    console.error("[unknown-words] Could not load the review queue.", { code: wordsError.code });
  }

  const videoIds = [...new Set((unknownWords ?? []).map((item) => item.video_id))];
  const [songsResult, transcriptsResult] = await Promise.all([
    videoIds.length
      ? supabase.from("songs").select("id,youtube_id,title").in("youtube_id", videoIds)
      : Promise.resolve({ data: [], error: null }),
    videoIds.length
      ? supabase.from("transcripts").select("video_id,lines_json").in("video_id", videoIds).eq("language", settings.sourceLanguage)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (songsResult.error) {
    console.error("[unknown-words] Could not load video titles.", { code: songsResult.error.code });
  }
  if (transcriptsResult.error) {
    console.error("[unknown-words] Could not load source-language transcripts.", { code: transcriptsResult.error.code });
  }

  const songsByVideoId = new Map((songsResult.data ?? []).map((song) => [song.youtube_id, song]));
  const transcriptsByVideoId = new Map<string, LyricLine[]>();
  for (const transcript of transcriptsResult.data ?? []) {
    if (!transcript.video_id || !Array.isArray(transcript.lines_json)) continue;
    transcriptsByVideoId.set(
      transcript.video_id,
      transcript.lines_json as unknown as LyricLine[],
    );
  }

  const phrases: UnknownWordReviewPhrase[] = [];
  for (const item of unknownWords ?? []) {
    const lines = transcriptsByVideoId.get(item.video_id);
    const lineIndex = lines?.findIndex((line) => line.id === item.line_id) ?? -1;
    const line = lineIndex >= 0 ? lines?.[lineIndex] : undefined;
    if (!line || typeof line.text !== "string" || typeof line.start !== "number" || typeof line.duration !== "number") continue;

    const words = [...new Set(item.words.map((word) => word.trim()).filter(Boolean))];
    const matchingWords = words.filter((word) => maskUnknownWord(line.text, word) !== null);
    if (!matchingWords.length) {
      console.warn("[unknown-words] Skipping a phrase with no matching target word.", {
        videoId: item.video_id,
        lineId: item.line_id,
      });
      continue;
    }

    phrases.push({
      id: `${item.video_id}:${item.line_id}`,
      lineId: item.line_id,
      lineIndex,
      youtubeId: item.video_id,
      songTitle: songsByVideoId.get(item.video_id)?.title ?? item.video_id,
      lineText: line.text,
      startTime: line.start,
      endTime: line.start + line.duration,
      words: matchingWords,
      correctStreak: item.correct_streak,
    });
  }

  return (
    <UnknownWordsReview
      initialPhrases={phrases}
      loadError={Boolean(wordsError || songsResult.error || transcriptsResult.error)}
    />
  );
}
