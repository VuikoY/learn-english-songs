import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import MyMistakesList, { type MistakeListItem } from "@/app/my-mistakes/MyMistakesList";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DICTIONARY } from "@/lib/i18n/dictionary";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";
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
    title: dictionary["mistakesList.title"],
    description: dictionary["mistakesList.description"],
  };
}

export default async function MyMistakesPage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/auth");

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user || user.is_anonymous) redirect("/auth");

  const cookieStore = await cookies();
  const settings = getInitialLanguages({
    settingsCookie: cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value,
    uiLanguageCookie: cookieStore.get(UI_LANGUAGE_COOKIE)?.value,
  });

  const { data: mistakes, error: mistakesError } = await supabase
    .from("user_mistakes")
    .select("id,video_id,line_id,correct_streak,next_review_at")
    .eq("user_id", user.id)
    .order("next_review_at", { ascending: true });

  const videoIds = [...new Set((mistakes ?? []).map((mistake) => mistake.video_id))];
  const [{ data: songs }, { data: transcripts }] = await Promise.all([
    videoIds.length
      ? supabase.from("songs").select("id,youtube_id,title").in("youtube_id", videoIds)
      : Promise.resolve({ data: [] }),
    videoIds.length
      ? supabase
          .from("transcripts")
          .select("video_id,lines_json")
          .in("video_id", videoIds)
          .eq("language", settings.sourceLanguage)
      : Promise.resolve({ data: [] }),
  ]);

  const songsByVideoId = new Map((songs ?? []).map((song) => [song.youtube_id, song]));
  const transcriptsByVideoId = new Map<string, LyricLine[]>();
  for (const transcript of transcripts ?? []) {
    if (!transcript.video_id || !Array.isArray(transcript.lines_json)) continue;
    transcriptsByVideoId.set(transcript.video_id, transcript.lines_json as unknown as LyricLine[]);
  }

  const items: MistakeListItem[] = [];
  for (const mistake of mistakes ?? []) {
    const lines = transcriptsByVideoId.get(mistake.video_id);
    const lineIndex = lines?.findIndex((line) => line.id === mistake.line_id) ?? -1;
    const line = lineIndex >= 0 ? lines?.[lineIndex] : undefined;
    if (!line) continue;
    const song = songsByVideoId.get(mistake.video_id);
    items.push({
      id: mistake.id,
      videoId: mistake.video_id,
      lineId: mistake.line_id,
      lineIndex,
      correctStreak: mistake.correct_streak,
      nextReviewAt: mistake.next_review_at,
      songTitle: song?.title ?? mistake.video_id,
      phrase: line && typeof line.text === "string" ? line.text : "",
      translation: line?.translations?.[settings.targetLanguage] ?? null,
      startTime: line && typeof line.start === "number" ? line.start : 0,
    });
  }

  const { data: countsRows, error: countsError } = await supabase.rpc(
    "get_mistake_counts",
    { p_source_language: settings.sourceLanguage },
  );
  if (mistakesError) console.error("[my-mistakes] Could not load mistakes.", { code: mistakesError.code });
  if (countsError) console.error("[my-mistakes] Could not load mistake counts.", { code: countsError.code });
  const counts = countsRows?.[0] ?? { total_count: 0, due_count: 0, resolved_mistakes_count: 0 };

  return (
    <MyMistakesList
      initialItems={items}
      initialCounts={counts}
      loadError={Boolean(mistakesError)}
    />
  );
}
