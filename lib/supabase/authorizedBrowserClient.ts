import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/supabase";

type AuthorizedClient = SupabaseClient<Database>;

export async function getAuthorizedBrowserClient(): Promise<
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
