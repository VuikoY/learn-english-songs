import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json } from "@/types/supabase";

export async function GET() {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });

  const { data: { user } } = await db.auth.getUser();
  if (!user || user.is_anonymous) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });

  const { data, error } = await db.rpc("sync_user_achievements", { p_event: {} });
  if (error) {
    console.error("[api/achievements] Achievement sync failed", { code: error.code });
    return NextResponse.json({ error: "ACHIEVEMENTS_LOOKUP_FAILED" }, { status: 500 });
  }

  return NextResponse.json(
    { achievements: data ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });

  const { data: { user } } = await db.auth.getUser();
  if (!user || user.is_anonymous) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });

  const event = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!event) return NextResponse.json({ error: "INVALID_ACHIEVEMENT_EVENT" }, { status: 400 });

  const allowed = [
    "sniper", "sapper", "nightOwl", "earlyBird", "weekendEnglish",
    "firstSprint", "targetWords", "durationSeconds", "accuracy",
  ];
  const safeEvent = Object.fromEntries(
    Object.entries(event).filter(([key, value]) =>
      allowed.includes(key) &&
      (typeof value === "boolean" || (["targetWords", "durationSeconds", "accuracy"].includes(key) && typeof value === "number")),
    ),
  );

  let isNewSprintRecord = false;
  const targetWords = safeEvent.targetWords;
  const durationSeconds = safeEvent.durationSeconds;
  if (
    typeof targetWords === "number" &&
    [100, 200, 500, 1000].includes(targetWords) &&
    typeof durationSeconds === "number"
  ) {
    const previous = await db
      .from("user_phrase_mix_sprint_records")
      .select("best_time_seconds")
      .eq("user_id", user.id)
      .eq("target_words", targetWords)
      .maybeSingle();
    isNewSprintRecord = !previous.data ||
      durationSeconds < Number(previous.data.best_time_seconds ?? 0);
  }

  const { data, error } = await db.rpc("sync_user_achievements", { p_event: safeEvent as Json });
  if (error) {
    console.error("[api/achievements] Achievement event sync failed", { code: error.code });
    return NextResponse.json({ error: "ACHIEVEMENT_EVENT_SAVE_FAILED" }, { status: 500 });
  }

  return NextResponse.json(
    { achievements: data ?? [], isNewSprintRecord },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
