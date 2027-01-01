import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Plan = { config: { daily_words_goal: number; mistakes_enabled: boolean; media_enabled: boolean; collection_enabled: boolean; sprint_enabled: boolean; include_unknown_words: boolean }; today: { date: string; media_done: boolean; collection_done: boolean; sprint_done: boolean } };
const defaults = (date: string): Plan => ({ config: { daily_words_goal: 300, mistakes_enabled: true, media_enabled: true, collection_enabled: true, sprint_enabled: true, include_unknown_words: false }, today: { date, media_done: false, collection_done: false, sprint_done: false } });
const day = () => new Date().toISOString().slice(0, 10);
async function account() {
  const db = await createSupabaseServerClient();
  if (!db) return null;
  const { data: { user } } = await db.auth.getUser();
  return user && !user.is_anonymous ? { db, user } : null;
}
function normalized(value: unknown): Plan {
  const base = defaults(day());
  if (!value || typeof value !== "object") return base;
  const raw = value as Partial<Plan>;
  const config = raw.config ?? base.config;
  const today = raw.today ?? base.today;
  return { config: { daily_words_goal: [100, 300, 700].includes(config.daily_words_goal) ? config.daily_words_goal : 300, mistakes_enabled: config.mistakes_enabled !== false, media_enabled: config.media_enabled !== false, collection_enabled: config.collection_enabled !== false, sprint_enabled: config.sprint_enabled !== false, include_unknown_words: config.include_unknown_words === true }, today: today.date === day() ? { date: day(), media_done: today.media_done === true, collection_done: today.collection_done === true, sprint_done: today.sprint_done === true } : base.today };
}
export async function GET() {
  const auth = await account();
  if (!auth) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const { data, error } = await auth.db.from("user_settings").select("learning_plan").eq("user_id", auth.user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "PLAN_LOOKUP_FAILED" }, { status: 500 });
  const plan = normalized(data?.learning_plan);
  if (!data || JSON.stringify(data.learning_plan) !== JSON.stringify(plan)) {
    const { error: saveError } = await auth.db.from("user_settings").upsert({ user_id: auth.user.id, learning_plan: plan }, { onConflict: "user_id" });
    if (saveError) return NextResponse.json({ error: "PLAN_SAVE_FAILED" }, { status: 500 });
  }
  return NextResponse.json({ plan }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function PATCH(request: Request) {
  const auth = await account();
  if (!auth) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const body = await request.json().catch(() => null) as { plan?: unknown; done?: unknown } | null;
  const { data } = await auth.db.from("user_settings").select("learning_plan").eq("user_id", auth.user.id).maybeSingle();
  const current = normalized(data?.learning_plan);
  if (body?.done === "media" || body?.done === "collection" || body?.done === "sprint") current.today[`${body.done}_done` as "media_done" | "collection_done" | "sprint_done"] = true;
  else if (body?.plan && typeof body.plan === "object") current.config = normalized({ config: body.plan, today: current.today }).config;
  else return NextResponse.json({ error: "INVALID_PLAN" }, { status: 400 });
  const { error } = await auth.db.from("user_settings").upsert({ user_id: auth.user.id, learning_plan: current }, { onConflict: "user_id" });
  if (error) return NextResponse.json({ error: "PLAN_SAVE_FAILED" }, { status: 500 });
  return NextResponse.json({ plan: current });
}

