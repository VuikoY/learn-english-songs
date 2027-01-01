import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getAuthorizedBrowserClient } from "@/lib/supabase/authorizedBrowserClient";

export type UnknownWordCounts = {
  total_count: number;
  due_count: number;
  resolved_unknown_words_count: number;
};

export type UnknownWordReviewResult = {
  correct_streak: number;
  resolved: boolean;
  total_count: number;
  due_count: number;
  resolved_unknown_words_count: number;
};

export async function addUnknownWord(videoId: string, lineId: string, word: string) {
  const { client, error: authError } = await getAuthorizedBrowserClient();
  if (!client) return { data: null, error: authError };
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError) return { data: null, error: userError };
  if (!userData.user) return { data: null, error: new Error("AUTH_REQUIRED") };

  const cleanedWord = word.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if (!cleanedWord || !videoId || !lineId) {
    return { data: null, error: new Error("UNKNOWN_WORD_INVALID") };
  }

  const { data, error } = await client.rpc("add_unknown_word", {
    p_video_id: videoId,
    p_line_id: lineId,
    p_word: cleanedWord,
  });
  if (error) return { data: null, error };
  const result = data[0];
  if (!result) return { data: null, error: new Error("UNKNOWN_WORD_NOT_ADDED") };
  return { data: result, error: null };
}

export async function recordUnknownWordReview(videoId: string, lineId: string, isCorrect: boolean) {
  const { client, error: authError } = await getAuthorizedBrowserClient();
  if (!client) return { data: null, error: authError };

  const { data, error } = await client.rpc("record_unknown_word_review", {
    p_video_id: videoId,
    p_line_id: lineId,
    p_is_correct: isCorrect,
  });
  if (error) return { data: null, error };
  const result = data[0];
  if (!result) return { data: null, error: new Error("UNKNOWN_WORD_REVIEW_NOT_RECORDED") };
  return { data: result satisfies UnknownWordReviewResult, error: null };
}

export async function getUnknownWordCounts(): Promise<
  { data: UnknownWordCounts | null; error: Error | null }
> {
  const client = getSupabaseBrowserClient();
  if (!client) return { data: null, error: new Error("SUPABASE_UNAVAILABLE") };

  const { data: userData, error: authError } = await client.auth.getUser();
  if (authError) return { data: null, error: authError };
  if (!userData.user || userData.user.is_anonymous) {
    return { data: null, error: new Error("AUTH_REQUIRED") };
  }

  const [activeResult, dueResult, settingsResult] = await Promise.all([
    client
      .from("user_unknown_words")
      .select("words")
      .eq("user_id", userData.user.id),
    client
      .from("user_unknown_words")
      .select("words")
      .eq("user_id", userData.user.id)
      .lte("next_review_at", new Date().toISOString()),
    client
      .from("user_settings")
      .select("resolved_unknown_words_count")
      .eq("user_id", userData.user.id)
      .maybeSingle(),
  ]);

  const missingResolvedColumn =
    settingsResult.error?.message.includes("resolved_unknown_words_count") &&
    settingsResult.error.message.includes("does not exist");
  const error =
    activeResult.error ??
    dueResult.error ??
    (missingResolvedColumn ? null : settingsResult.error);
  if (error) return { data: null, error };

  const uniqueWords = (rows: { words: string[] }[] | null) =>
    (rows ?? []).reduce(
      (count, row) =>
        count +
        new Set(
          row.words.map((word) => word.trim().toLocaleLowerCase()).filter(Boolean),
        ).size,
      0,
    );

  return {
    data: {
      total_count: uniqueWords(activeResult.data),
      due_count: uniqueWords(dueResult.data),
      resolved_unknown_words_count: settingsResult.data?.resolved_unknown_words_count ?? 0,
    },
    error: null,
  };
}
