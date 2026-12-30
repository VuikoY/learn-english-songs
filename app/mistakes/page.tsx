import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import type { Metadata } from "next";
import MistakesReview from "@/app/mistakes/MistakesReview";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DICTIONARY } from "@/lib/i18n/dictionary";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";
import type { LyricLine } from "@/lib/types";
import type { MistakeMixPhrase } from "@/components/game/PhraseMixGame";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const requestHeaders = await headers();
  const settings = getInitialLanguages({
    settingsCookie: cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value,
    uiLanguageCookie: cookieStore.get(UI_LANGUAGE_COOKIE)?.value,
    acceptLanguage: requestHeaders.get("accept-language") ?? undefined,
  });
  const dictionary = DICTIONARY[settings.uiLanguage];
  return { title: dictionary["mistakes.title"], description: dictionary["mistakes.description"] };
}

export default async function MistakesPage() {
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
    .select("video_id,line_id,correct_streak,next_review_at")
    .eq("user_id", user.id)
    .lte("next_review_at", new Date().toISOString())
    .order("next_review_at", { ascending: true });

  if (mistakesError) console.error("[mistakes] Could not load mistake queue.", { code: mistakesError.code });

  const videoIds = [...new Set((mistakes ?? []).map((mistake) => mistake.video_id))];
  const [{ data: songs }, { data: transcripts }] = await Promise.all([
    videoIds.length
      ? supabase.from("songs").select("id,youtube_id,title,created_by").in("youtube_id", videoIds)
      : Promise.resolve({ data: [] }),
    videoIds.length
      ? supabase.from("transcripts").select("video_id,lines_json").in("video_id", videoIds).eq("language", settings.sourceLanguage)
      : Promise.resolve({ data: [] }),
  ]);

  const songsByVideoId = new Map((songs ?? []).map((song) => [song.youtube_id, song]));
  const transcriptsByVideoId = new Map<string, { lines: LyricLine[] }>();
  for (const transcript of transcripts ?? []) {
    if (!transcript.video_id || !Array.isArray(transcript.lines_json)) continue;
    transcriptsByVideoId.set(transcript.video_id, {
      lines: transcript.lines_json as unknown as LyricLine[],
    });
  }

  const phrases: MistakeMixPhrase[] = [];
  for (const mistake of mistakes ?? []) {
    const transcript = transcriptsByVideoId.get(mistake.video_id);
    const lineIndex = transcript?.lines.findIndex((line) => line.id === mistake.line_id) ?? -1;
    const line = lineIndex >= 0 ? transcript?.lines[lineIndex] : undefined;
    if (!transcript || !line || typeof line.text !== "string" || typeof line.start !== "number" || typeof line.duration !== "number") continue;
    const song = songsByVideoId.get(mistake.video_id);
    phrases.push({
      id: `${mistake.video_id}:${mistake.line_id}`,
      lineId: mistake.line_id,
      lineIndex,
      youtubeId: mistake.video_id,
      songTitle: song?.title ?? mistake.video_id,
      lineText: line.text,
      startTime: line.start,
      endTime: line.start + line.duration,
      songId: song?.id ?? "",
      correctStreak: mistake.correct_streak,
      canEdit: Boolean(song?.id && song.created_by === user.id),
      lines: song?.created_by === user.id ? transcript.lines : undefined,
    });
  }

  const { data: countsRows, error: countsError } = await supabase.rpc(
    "get_mistake_counts",
    { p_source_language: settings.sourceLanguage },
  );
  if (countsError) console.error("[mistakes] Could not load mistake counts.", { code: countsError.code });
  const counts = countsRows?.[0] ?? { total_count: 0, due_count: 0, resolved_mistakes_count: 0 };

  return <MistakesReview initialPhrases={phrases} initialCounts={counts} />;
}
