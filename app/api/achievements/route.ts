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

  const allowed = ["sniper", "sapper", "nightOwl", "earlyBird", "weekendEnglish"];
  const safeEvent = Object.fromEntries(
    Object.entries(event).filter(([key, value]) => allowed.includes(key) && typeof value === "boolean"),
  );

  const { data, error } = await db.rpc("sync_user_achievements", { p_event: safeEvent as Json });
  if (error) {
    console.error("[api/achievements] Achievement event sync failed", { code: error.code });
    return NextResponse.json({ error: "ACHIEVEMENT_EVENT_SAVE_FAILED" }, { status: 500 });
  }

  return NextResponse.json(
    { achievements: data ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
