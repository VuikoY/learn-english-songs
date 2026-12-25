import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const REPORTABLE_ERROR_CODES = new Set([100, 101, 150]);
const YOUTUBE_ID_PATTERN = /^[\w-]{11}$/u;

export async function POST(request: Request) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user || user.is_anonymous) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (user.app_metadata?.role !== "admin") return NextResponse.json({ error: "ADMIN_REQUIRED" }, { status: 403 });

  const input = await request.json().catch(() => null) as {
    videoId?: unknown;
    errorCode?: unknown;
  } | null;
  if (
    !input ||
    typeof input.videoId !== "string" ||
    !YOUTUBE_ID_PATTERN.test(input.videoId) ||
    typeof input.errorCode !== "number" ||
    !REPORTABLE_ERROR_CODES.has(input.errorCode)
  ) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  const { data: rowsAffected, error } = await db.rpc("report_broken_phrase_mix_video", {
    p_video_id: input.videoId,
  });
  if (error) {
    console.error("[api/videos/report-broken] Could not mark video unavailable", { code: error.code });
    return NextResponse.json({ error: "VIDEO_REPORT_FAILED" }, { status: 500 });
  }
  if (!rowsAffected) return NextResponse.json({ error: "VIDEO_NOT_FOUND" }, { status: 404 });

  return NextResponse.json({ reported: true });
}
