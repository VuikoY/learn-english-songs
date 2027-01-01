import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { syncCompletedUserCourses } from "@/lib/courses/syncCompletedUserCourses";
import type { Json } from "@/types/supabase";

const DIFFICULTIES = ["Easy", "Medium", "Hard"] as const;

export async function POST(request: Request) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_UNAVAILABLE" }, { status: 503 });

  const { data: { user } } = await db.auth.getUser();
  if (!user || user.is_anonymous) {
    return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  }

  const input = await request.json().catch(() => null) as {
    mediaId?: unknown;
    collectionId?: unknown;
    difficulty?: unknown;
    accuracy?: unknown;
    wordsCompleted?: unknown;
    totalWords?: unknown;
    mistakesCount?: unknown;
  } | null;

  if (
    !input ||
    !(
      (typeof input.mediaId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.mediaId) && input.collectionId === undefined) ||
      (typeof input.collectionId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.collectionId) && input.mediaId === undefined)
    ) ||
    typeof input.difficulty !== "string" ||
    !DIFFICULTIES.includes(input.difficulty as typeof DIFFICULTIES[number]) ||
    typeof input.accuracy !== "number" ||
    !Number.isFinite(input.accuracy) ||
    input.accuracy < 0 ||
    input.accuracy > 100 ||
    !Number.isInteger(input.wordsCompleted) ||
    !Number.isInteger(input.totalWords) ||
    !Number.isInteger(input.mistakesCount) ||
    (input.wordsCompleted as number) < 0 ||
    (input.totalWords as number) < 1 ||
    (input.wordsCompleted as number) > (input.totalWords as number) ||
    (input.mistakesCount as number) < 0
  ) {
    return NextResponse.json({ error: "INVALID_PROGRESS" }, { status: 400 });
  }

  const difficulty = input.difficulty as typeof DIFFICULTIES[number];
  const accuracy = input.accuracy;
  const completed = accuracy >= 80;
  const collectionId = typeof input.collectionId === "string" ? input.collectionId : null;
  const lookup = collectionId
    ? await db.from("user_collection_progress").select("accuracy,words_completed,total_words,mistakes_count,is_completed,completed_at").eq("user_id", user.id).eq("collection_id", collectionId).eq("difficulty", difficulty).maybeSingle()
    : await db.from("user_media_progress").select("accuracy,words_completed,total_words,mistakes_count,is_completed,completed_at").eq("user_id", user.id).eq("media_id", input.mediaId as string).eq("difficulty", difficulty).maybeSingle();
  const previous = lookup.data;
  const lookupError = lookup.error;
  if (lookupError) {
    console.error("[api/media-progress] Progress lookup failed", lookupError);
    return NextResponse.json({ error: "PROGRESS_SAVE_FAILED" }, { status: 500 });
  }

  const useCurrentAttempt = !previous || accuracy >= previous.accuracy;
  const isCompleted = completed || previous?.is_completed === true;
  const progressValues = {
    user_id: user.id,
    difficulty,
    accuracy: useCurrentAttempt ? accuracy : previous.accuracy,
    words_completed: useCurrentAttempt ? input.wordsCompleted as number : previous.words_completed,
    total_words: useCurrentAttempt ? input.totalWords as number : previous.total_words,
    mistakes_count: useCurrentAttempt ? input.mistakesCount as number : previous.mistakes_count,
    is_completed: isCompleted,
    completed_at: previous?.completed_at ?? (completed ? new Date().toISOString() : null),
  };
  const saveResult = collectionId
    ? await db.from("user_collection_progress").upsert({ ...progressValues, collection_id: collectionId }, { onConflict: "user_id,collection_id,difficulty" })
    : await db.from("user_media_progress").upsert({ ...progressValues, media_id: input.mediaId as string }, { onConflict: "user_id,media_id,difficulty" });
  const saveError = saveResult.error;

  if (saveError) {
    console.error("[api/media-progress] Progress save failed", saveError);
    return NextResponse.json({ error: "PROGRESS_SAVE_FAILED" }, { status: 500 });
  }

  if (completed) {
    const { data: settings } = await db.from("user_settings").select("learning_plan").eq("user_id", user.id).maybeSingle();
    const current = settings?.learning_plan && typeof settings.learning_plan === "object" ? settings.learning_plan as Record<string, unknown> : {};
    const today = current.today && typeof current.today === "object" ? current.today as Record<string, unknown> : {};
    const date = new Date().toISOString().slice(0, 10);
    const sameDay = date === today.date;
    const next = { config: current.config ?? { daily_words_goal: 300, mistakes_enabled: true, media_enabled: true, collection_enabled: true, sprint_enabled: true, include_unknown_words: false }, today: { date, media_done: collectionId ? sameDay && today.media_done === true : true, collection_done: collectionId ? true : sameDay && today.collection_done === true, sprint_done: sameDay && today.sprint_done === true } } as NonNullable<Json>;
    await db.from("user_settings").upsert({ user_id: user.id, learning_plan: next }, { onConflict: "user_id" });
  }

  if (collectionId && completed) {
    const { error: completionOverrideError } = await db.from("user_collection_completion")
      .delete()
      .eq("user_id", user.id)
      .eq("collection_id", collectionId);
    if (completionOverrideError) {
      console.error("[api/media-progress] Could not clear manual collection completion override", { code: completionOverrideError.code });
      return NextResponse.json({ error: "PROGRESS_SAVE_FAILED" }, { status: 500 });
    }
    try {
      await syncCompletedUserCourses(db, user.id);
    } catch (syncError) {
      console.error("[api/media-progress] Could not sync completed courses", syncError);
      return NextResponse.json({ error: "PROGRESS_SAVE_FAILED" }, { status: 500 });
    }
  }

  return NextResponse.json({ saved: true, isCompleted });
}
