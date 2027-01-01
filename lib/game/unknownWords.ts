import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export type UnknownWordCounts = {
  total_count: number;
  due_count: number;
  resolved_unknown_words_count: number;
};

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
      .select("id", { count: "exact", head: true })
      .eq("user_id", userData.user.id),
    client
      .from("user_unknown_words")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userData.user.id)
      .lte("next_review_at", new Date().toISOString()),
    client
      .from("user_settings")
      .select("resolved_unknown_words_count")
      .eq("user_id", userData.user.id)
      .maybeSingle(),
  ]);

  const error = activeResult.error ?? dueResult.error ?? settingsResult.error;
  if (error) return { data: null, error };

  return {
    data: {
      total_count: activeResult.count ?? 0,
      due_count: dueResult.count ?? 0,
      resolved_unknown_words_count: settingsResult.data?.resolved_unknown_words_count ?? 0,
    },
    error: null,
  };
}
