import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

export type MistakeCounts = {
  total_count: number;
  due_count: number;
  resolved_mistakes_count: number;
};

export type MistakeAttemptState = {
  correct_streak: number | null;
  resolved: boolean;
  total_count: number;
  due_count: number;
};

export type MistakeAttempt = {
  videoId: string;
  lineIndex: number;
  isCorrect: boolean;
  fromMistakesPage?: boolean;
};

type AuthorizedClient = SupabaseClient<Database>;

async function getAuthorizedClient(): Promise<
  { client: AuthorizedClient; error: null } | { client: null; error: Error }
> {
  const client = getSupabaseBrowserClient();
  if (!client) return { client: null, error: new Error("SUPABASE_UNAVAILABLE") };

  const { data, error } = await client.auth.getUser();
  if (error) return { client: null, error };
  if (!data.user || data.user.is_anonymous) {
    return { client: null, error: new Error("AUTH_REQUIRED") };
  }
  return { client, error: null };
}

export async function recordMistakeAttempt(attempt: MistakeAttempt) {
  const { client, error: authError } = await getAuthorizedClient();
  if (!client) return { data: null, error: authError };

  const { data, error } = await client.rpc("record_mistake_attempt", {
    p_video_id: attempt.videoId,
    p_line_index: attempt.lineIndex,
    p_is_correct: attempt.isCorrect,
    p_from_mistakes_page: attempt.fromMistakesPage ?? false,
  });
  if (error) return { data: null, error };
  const state = data[0];
  if (!state) return { data: null, error: new Error("MISTAKE_ATTEMPT_NOT_RECORDED") };
  return { data: state, error: null };
}

export async function getMistakeCounts() {
  const { client, error: authError } = await getAuthorizedClient();
  if (!client) return { data: null, error: authError };

  const { data, error } = await client.rpc("get_mistake_counts");
  if (error) return { data: null, error };
  const counts = data[0];
  if (!counts) return { data: null, error: new Error("MISTAKE_COUNTS_UNAVAILABLE") };
  return { data: counts satisfies MistakeCounts, error: null };
}
