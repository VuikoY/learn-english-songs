import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import MyUnknownWordsList, { type UnknownWordListItem } from "@/app/my-unknown-words/MyUnknownWordsList";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DICTIONARY } from "@/lib/i18n/dictionary";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";
import type { LyricLine } from "@/lib/types";
import { parseWordCollectionRefs, wordCollectionItemId } from "@/lib/wordCollectionRefs";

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
    title: dictionary["unknownWordsList.title"],
    description: dictionary["unknownWordsList.description"],
  };
}

export default async function MyUnknownWordsPage() {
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
    .select("id,video_id,line_id,words,correct_streak,next_review_at")
    .eq("user_id", user.id)
    .order("next_review_at", { ascending: true });

  const videoIds = [...new Set((unknownWords ?? []).map((item) => item.video_id))];
  const transcriptClient = createSupabaseAdminClient() ?? supabase;
  const [{ data: songs }, { data: transcripts, error: transcriptError }, settingsResult, collectionsResult] = await Promise.all([
    videoIds.length
      ? supabase.from("songs").select("id,youtube_id,title").in("youtube_id", videoIds)
      : Promise.resolve({ data: [], error: null }),
    videoIds.length
      ? transcriptClient.from("transcripts").select("video_id,language,lines_json").in("video_id", videoIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("user_settings").select("resolved_unknown_words_count").eq("user_id", user.id).maybeSingle(),
    supabase.from("word_collections").select("id,title,user_id,items_jsonb"),
  ]);

  if (wordsError) console.error("[my-unknown-words] Could not load unknown words.", { code: wordsError.code });
  if (transcriptError) console.error("[my-unknown-words] Could not load video transcripts.", { code: transcriptError.code });
  if (collectionsResult.error) console.error("[my-unknown-words] Could not load collection links.", { code: collectionsResult.error.code });

  const songsByVideoId = new Map((songs ?? []).map((song) => [song.youtube_id, song]));
  const transcriptsByVideoId = new Map<string, { language: string | null; lines: LyricLine[] }[]>();
  for (const transcript of transcripts ?? []) {
    if (!transcript.video_id || !Array.isArray(transcript.lines_json)) continue;
    const matchingTranscripts = transcriptsByVideoId.get(transcript.video_id) ?? [];
    matchingTranscripts.push({ language: transcript.language, lines: transcript.lines_json as unknown as LyricLine[] });
    transcriptsByVideoId.set(transcript.video_id, matchingTranscripts);
  }
  const collectionsByItem = new Map<string, { id: string; title: string; owned: boolean }>();
  for (const collection of collectionsResult.data ?? []) {
    for (const ref of parseWordCollectionRefs(collection.items_jsonb)) {
      const itemId = wordCollectionItemId(ref);
      const owned = collection.user_id === user.id;
      const current = collectionsByItem.get(itemId);
      if (!current || (!current.owned && owned)) {
        collectionsByItem.set(itemId, { id: collection.id, title: collection.title, owned });
      }
    }
  }

  const items: UnknownWordListItem[] = [];
  for (const unknownWord of unknownWords ?? []) {
    const transcriptsForVideo = transcriptsByVideoId.get(unknownWord.video_id) ?? [];
    const transcript = transcriptsForVideo.find((candidate) =>
      candidate.language === settings.sourceLanguage && candidate.lines.some((line) => line.id === unknownWord.line_id),
    ) ?? transcriptsForVideo.find((candidate) =>
      candidate.lines.some((line) => line.id === unknownWord.line_id),
    );
    const lineIndex = transcript?.lines.findIndex((line) => line.id === unknownWord.line_id) ?? -1;
    const line = lineIndex >= 0 ? transcript?.lines[lineIndex] : undefined;
    const collection = collectionsByItem.get(wordCollectionItemId({
      video_id: unknownWord.video_id,
      line_id: unknownWord.line_id,
    }));
    const song = songsByVideoId.get(unknownWord.video_id);
    const songTitle = song?.title?.trim();
    items.push({
      id: unknownWord.id,
      videoId: unknownWord.video_id,
      lineId: unknownWord.line_id,
      lineIndex,
      words: [...new Set(unknownWord.words.map((word) => word.trim()).filter(Boolean))],
      correctStreak: unknownWord.correct_streak,
      nextReviewAt: unknownWord.next_review_at,
      songTitle: songTitle || unknownWord.video_id,
      hasSongTitle: Boolean(songTitle),
      ...(collection ? { collectionId: collection.id, collectionTitle: collection.title } : {}),
      context: typeof line?.text === "string" ? line.text : "",
      contextTranslations: line?.translations,
      startTime: typeof line?.start === "number" ? line.start : 0,
    });
  }

  const counts = {
    total_count: items.reduce(
      (count, item) =>
        count +
        new Set(
          item.words.map((word) => word.trim().toLocaleLowerCase()).filter(Boolean),
        ).size,
      0,
    ),
    due_count: 0,
    resolved_unknown_words_count: settingsResult.data?.resolved_unknown_words_count ?? 0,
  };

  return (
    <MyUnknownWordsList
      initialItems={items}
      initialCounts={counts}
      loadError={Boolean(wordsError)}
    />
  );
}
