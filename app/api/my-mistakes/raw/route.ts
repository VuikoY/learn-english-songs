import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });

  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError) {
    console.error("[api/my-mistakes/raw] Authentication lookup failed", { code: authError.code });
    return NextResponse.json({ error: "AUTH_LOOKUP_FAILED" }, { status: 500 });
  }
  if (!user || user.is_anonymous) {
    return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  }

  const { data, error } = await db
    .from("user_mistakes")
    .select("id,video_id,line_id,correct_streak,next_review_at,created_at,updated_at")
    .eq("user_id", user.id)
    .order("next_review_at", { ascending: true });

  if (error) {
    console.error("[api/my-mistakes/raw] Could not load mistake rows", { code: error.code });
    return NextResponse.json({ error: "MISTAKE_ROWS_LOOKUP_FAILED" }, { status: 500 });
  }

  return NextResponse.json(
    { totalRows: data.length, rows: data },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
