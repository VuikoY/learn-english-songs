import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCollectionsCompletedAt, getNextReviewAt } from "@/lib/courses/reviewSchedule";
import { calculateCourseProgress, normalizeCoursePhrase } from "@/lib/courses/courseProgress";
import { parseWordCollectionRefs, wordCollectionItemId } from "@/lib/wordCollectionRefs";

type Context = { params: Promise<{ courseIdentifier: string }> };

function normalizePhrase(value: string): string {
  return normalizeCoursePhrase(value);
}

export async function GET(_request: Request, { params }: Context) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });

  const { courseIdentifier: slug } = await params;
  const { data: course, error: courseError } = await db
    .from("courses")
    .select("id,slug,title,description,language_pair,required_review_rounds")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (courseError) {
    console.error("[api/course-review] Could not load course", { code: courseError.code });
    return NextResponse.json({ code: "COURSE_LOAD_FAILED" }, { status: 500 });
  }
  if (!course) return NextResponse.json({ code: "COURSE_NOT_FOUND" }, { status: 404 });

  const { data: units, error: unitsError } = await db
    .from("course_units")
    .select("id")
    .eq("course_id", course.id)
    .order("order", { ascending: true });
  if (unitsError) {
    console.error("[api/course-review] Could not load course units", { code: unitsError.code });
    return NextResponse.json({ code: "COURSE_LOAD_FAILED" }, { status: 500 });
  }
  const unitIds = (units ?? []).map((unit) => unit.id);
  const { data: lessons, error: lessonsError } = unitIds.length
    ? await db.from("course_lessons").select("collection_id").in("unit_id", unitIds).order("order", { ascending: true })
    : { data: [], error: null };
  if (lessonsError) {
    console.error("[api/course-review] Could not load course lessons", { code: lessonsError.code });
    return NextResponse.json({ code: "COURSE_LOAD_FAILED" }, { status: 500 });
  }
  const collectionIds = [...new Set((lessons ?? []).map((lesson) => lesson.collection_id))];
  const { data: collections, error: collectionsError } = collectionIds.length
    ? await db.from("word_collections").select("id,user_id,source_language,items_jsonb").in("id", collectionIds)
    : { data: [], error: null };
  if (collectionsError) {
    console.error("[api/course-review] Could not load course collections", { code: collectionsError.code });
    return NextResponse.json({ code: "COURSE_LOAD_FAILED" }, { status: 500 });
  }
  const collectionOwnerIds = new Map((collections ?? []).map((collection) => [collection.id, collection.user_id]));
  const collectionRefs = (collections ?? []).flatMap((collection) =>
    parseWordCollectionRefs(collection.items_jsonb).map((ref) => ({
      ...ref,
      collection_id: collection.id,
      language: collection.source_language,
    })),
  );
  const videoIds = [...new Set(collectionRefs.map((ref) => ref.video_id))];
  const transcriptAdmin = createSupabaseAdminClient();
  if (videoIds.length > 0 && !transcriptAdmin) {
    return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  const transcriptDb = transcriptAdmin ?? db;
  const [transcriptResult, songsResult] = await Promise.all([
    videoIds.length
      ? transcriptDb.from("transcripts").select("video_id,language,lines_json,has_hardcoded_subs").in("video_id", videoIds)
      : Promise.resolve({ data: [], error: null }),
    videoIds.length
      ? db.from("songs").select("id,youtube_id,title").in("youtube_id", videoIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (transcriptResult.error || songsResult.error) {
    console.error("[api/course-review] Could not load transcript-backed course phrases", { transcripts: transcriptResult.error?.code, songs: songsResult.error?.code });
    return NextResponse.json({ code: "COURSE_LOAD_FAILED" }, { status: 500 });
  }
  const songsByVideoId = new Map((songsResult.data ?? []).map((song) => [song.youtube_id, song]));
  const itemRows = collectionRefs.flatMap((ref) => {
    const transcript = (transcriptResult.data ?? []).find((row) => row.video_id === ref.video_id && row.language === ref.language);
    const lines = Array.isArray(transcript?.lines_json) ? transcript.lines_json : [];
    const lineIndex = lines.findIndex((candidate) =>
      typeof candidate === "object" && candidate !== null && !Array.isArray(candidate) &&
      "id" in candidate && candidate.id === ref.line_id,
    );
    const line = lineIndex < 0 ? null : lines[lineIndex];
    if (typeof line !== "object" || line === null || Array.isArray(line) ||
      !("text" in line) || typeof line.text !== "string" ||
      !("start" in line) || typeof line.start !== "number" ||
      !("duration" in line) || typeof line.duration !== "number") return [];
    const song = songsByVideoId.get(ref.video_id);
    return [{
      id: wordCollectionItemId(ref),
      lineIndex,
      collection_id: ref.collection_id,
      video_id: ref.video_id,
      song_id: song?.id ?? null,
      video_title: song?.title ?? null,
      line_text: line.text,
      start_time: line.start,
      end_time: line.start + line.duration,
      has_hardcoded_subs: transcript?.has_hardcoded_subs ?? false,
    }];
  });
  const unique = new Map<string, CollectionPhrase>();
  for (const item of itemRows ?? []) {
    const normalized = normalizePhrase(item.line_text);
    if (!normalized || unique.has(normalized)) continue;
    const song = songsByVideoId.get(item.video_id);
    const youtubeId = item.video_id;
    if (!youtubeId) continue;
    unique.set(normalized, {
      id: item.id,
      lineIndex: item.lineIndex,
      youtubeId,
      songTitle: song?.title ?? item.video_title ?? course.title,
      lineText: item.line_text.trim(),
      startTime: Number(item.start_time),
      endTime: Number(item.end_time),
      songId: item.song_id ?? "",
      hasHardcodedSubs: item.has_hardcoded_subs,
      collectionId: item.collection_id,
      collectionOwner: false,
      authorId: null,
      sourceLineIndex: null,
      sourceLines: [],
    });
  }

  const { data: { user } } = await db.auth.getUser();
  const account = user && !user.is_anonymous ? user : null;
  if (account) {
    for (const phrase of unique.values()) {
      phrase.collectionOwner = Boolean(
        phrase.collectionId &&
        collectionOwnerIds.get(phrase.collectionId) === account.id,
      );
    }
  }
  const [progressResult, completionResult, collectionProgressResult] = account && collectionIds.length
    ? await Promise.all([
      db.from("user_course_progress").select("completed_review_rounds,last_mix_completed_at,mix_position,mix_phrase_ids,mix_phrase_memory,mix_results,mix_started_at").eq("user_id", account.id).eq("course_id", course.id).maybeSingle(),
      db.from("user_collection_completion").select("collection_id,is_completed,updated_at").eq("user_id", account.id).in("collection_id", collectionIds),
      db.from("user_collection_progress").select("collection_id,is_completed,completed_at").eq("user_id", account.id).in("collection_id", collectionIds),
    ])
    : [
      { data: null, error: null },
      { data: [], error: null },
      { data: [], error: null },
    ];
  const progressError = progressResult.error ?? completionResult.error ?? collectionProgressResult.error;
  if (progressError) {
    console.error("[api/course-review] Could not load learner progress", { code: progressError.code });
    return NextResponse.json({ code: "COURSE_LOAD_FAILED" }, { status: 500 });
  }
  const completedCollections = new Set([
    ...(completionResult.data ?? []).filter((row) => row.is_completed).map((row) => row.collection_id),
    ...(collectionProgressResult.data ?? []).filter((row) => row.is_completed).map((row) => row.collection_id),
  ]);
  const completedReviewRounds = progressResult.data?.completed_review_rounds ?? 0;
  const allCollectionsCompleted = collectionIds.length > 0 &&
    collectionIds.every((collectionId) => completedCollections.has(collectionId));
  const collectionsCompletedAt = allCollectionsCompleted
    ? getCollectionsCompletedAt(collectionIds, [
      ...(completionResult.data ?? []).map((row) => ({
        collectionId: row.collection_id,
        isCompleted: row.is_completed,
        completedAt: row.updated_at,
      })),
      ...(collectionProgressResult.data ?? []).map((row) => ({
        collectionId: row.collection_id,
        isCompleted: row.is_completed,
        completedAt: row.completed_at,
      })),
    ])
    : null;
  const nextReviewAt = getNextReviewAt(
    completedReviewRounds,
    course.required_review_rounds,
    collectionsCompletedAt,
    progressResult.data?.last_mix_completed_at ?? null,
  );
  const isCompleted = allCollectionsCompleted && completedReviewRounds >= course.required_review_rounds;
  const uniquePhraseCount = unique.size;
  const progressPercent = calculateCourseProgress({
    phraseCount: uniquePhraseCount,
    completedPhraseCount: allCollectionsCompleted ? uniquePhraseCount : 0,
    requiredReviewRounds: course.required_review_rounds,
    completedReviewRounds,
  });
  if (!allCollectionsCompleted || completedReviewRounds >= course.required_review_rounds ||
    !nextReviewAt || Date.now() < Date.parse(nextReviewAt)) {
    return NextResponse.json({ code: "REVIEW_NOT_AVAILABLE", nextReviewAt }, {
      status: 409,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  return NextResponse.json({
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
      description: course.description,
      languagePair: course.language_pair,
      requiredReviewRounds: course.required_review_rounds,
      completedReviewRounds,
      allCollectionsCompleted,
      isCompleted,
      collectionsCompletedAt,
      nextReviewAt,
      collectionCount: collectionIds.length,
      phraseCount: uniquePhraseCount,
      completedPhraseCount: allCollectionsCompleted ? uniquePhraseCount : 0,
      progressPercent,
      mixPosition: progressResult.data?.mix_position ?? 0,
      mixPhraseIds: progressResult.data?.mix_phrase_ids ?? [],
      mixPhraseMemory: progressResult.data?.mix_phrase_memory ?? {},
      mixResults: progressResult.data?.mix_results ?? [],
      mixStartedAt: progressResult.data?.mix_started_at ?? null,
    },
    items: [...unique.values()],
  }, { headers: { "Cache-Control": "private, no-store" } });
}

type CollectionPhrase = {
  id: string;
  lineIndex: number;
  youtubeId: string;
  songTitle: string;
  lineText: string;
  startTime: number;
  endTime: number;
  songId: string;
  hasHardcodedSubs?: boolean;
  collectionId: string;
  collectionOwner: boolean;
  authorId: string | null;
  sourceLineIndex: null;
  sourceLines: [];
};

export async function PATCH(request: Request, { params }: Context) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user || user.is_anonymous) return NextResponse.json({ code: "AUTH_REQUIRED" }, { status: 401 });

  const { courseIdentifier: slug } = await params;
  const { data: course, error: courseError } = await db
    .from("courses")
    .select("id,required_review_rounds")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (courseError) {
    console.error("[api/course-review] Could not load course for progress", { code: courseError.code });
    return NextResponse.json({ code: "COURSE_LOAD_FAILED" }, { status: 500 });
  }
  if (!course) return NextResponse.json({ code: "COURSE_NOT_FOUND" }, { status: 404 });

  const body = await request.json().catch(() => null) as {
    completedReviewRounds?: unknown;
    mixPosition?: unknown;
    mixPhraseIds?: unknown;
    mixPhraseMemory?: unknown;
    mixResults?: unknown;
    mixStartedAt?: unknown;
  } | null;
  const completedReviewRounds = Number(body?.completedReviewRounds);
  if (!Number.isInteger(completedReviewRounds) || completedReviewRounds < 0 || completedReviewRounds > course.required_review_rounds) {
    return NextResponse.json({ code: "INVALID_COURSE_PROGRESS" }, { status: 400 });
  }
  const { data: previousProgress, error: previousProgressError } = await db.from("user_course_progress")
    .select("completed_review_rounds,last_mix_completed_at")
    .eq("user_id", user.id)
    .eq("course_id", course.id)
    .maybeSingle();
  if (previousProgressError) {
    console.error("[api/course-review] Could not load saved course progress", { code: previousProgressError.code });
    return NextResponse.json({ code: "COURSE_PROGRESS_SAVE_FAILED" }, { status: 500 });
  }
  const previousRounds = previousProgress?.completed_review_rounds ?? 0;
  if (
    completedReviewRounds === previousRounds &&
    body?.mixPosition !== undefined
  ) {
    if (
      !Number.isInteger(body.mixPosition) ||
      (body.mixPosition as number) < 0 ||
      !Array.isArray(body.mixPhraseIds) ||
      !body.mixPhraseIds.every((id) => typeof id === "string") ||
      typeof body.mixPhraseMemory !== "object" || body.mixPhraseMemory === null ||
      !Array.isArray(body.mixResults) ||
      typeof body.mixStartedAt !== "number" ||
      !Number.isFinite(body.mixStartedAt)
    ) {
      return NextResponse.json({ code: "INVALID_COURSE_PROGRESS" }, { status: 400 });
    }
    const now = new Date().toISOString();
    const { error: stateError } = await db.from("user_course_progress").upsert({
      user_id: user.id,
      course_id: course.id,
      completed_review_rounds: previousRounds,
      is_completed: previousRounds >= course.required_review_rounds,
      mix_position: body.mixPosition as number,
      mix_phrase_ids: body.mixPhraseIds,
      mix_phrase_memory: body.mixPhraseMemory,
      mix_results: body.mixResults,
      mix_started_at: new Date(body.mixStartedAt as number).toISOString(),
      updated_at: now,
    }, { onConflict: "user_id,course_id" });
    if (stateError) {
      console.error("[api/course-review] Could not save course mix state", { code: stateError.code });
      return NextResponse.json({ code: "COURSE_PROGRESS_SAVE_FAILED" }, { status: 500 });
    }
    return NextResponse.json({
      completedReviewRounds: previousRounds,
      isCompleted: previousRounds >= course.required_review_rounds,
    }, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (completedReviewRounds < previousRounds || completedReviewRounds > previousRounds + 1) {
    return NextResponse.json({ code: "INVALID_COURSE_PROGRESS" }, { status: 400 });
  }
  if (completedReviewRounds === previousRounds) {
    return NextResponse.json({
      completedReviewRounds,
      isCompleted: completedReviewRounds >= course.required_review_rounds,
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const { data: units, error: unitsError } = await db.from("course_units").select("id").eq("course_id", course.id);
  if (unitsError) {
    console.error("[api/course-review] Could not verify course collections", { code: unitsError.code });
    return NextResponse.json({ code: "COURSE_PROGRESS_SAVE_FAILED" }, { status: 500 });
  }
  const unitIds = (units ?? []).map((unit) => unit.id);
  const { data: lessons, error: lessonsError } = unitIds.length
    ? await db.from("course_lessons").select("collection_id").in("unit_id", unitIds)
    : { data: [], error: null };
  if (lessonsError) {
    console.error("[api/course-review] Could not verify course lessons", { code: lessonsError.code });
    return NextResponse.json({ code: "COURSE_PROGRESS_SAVE_FAILED" }, { status: 500 });
  }
  const courseCollectionIds = [...new Set((lessons ?? []).map((lesson) => lesson.collection_id))];
  const [completionResult, collectionProgressResult] = courseCollectionIds.length
    ? await Promise.all([
      db.from("user_collection_completion").select("collection_id,is_completed,updated_at").eq("user_id", user.id).in("collection_id", courseCollectionIds),
      db.from("user_collection_progress").select("collection_id,is_completed,completed_at").eq("user_id", user.id).in("collection_id", courseCollectionIds),
    ])
    : [{ data: [], error: null }, { data: [], error: null }];
  const completionError = completionResult.error ?? collectionProgressResult.error;
  if (completionError) {
    console.error("[api/course-review] Could not verify collection completion", { code: completionError.code });
    return NextResponse.json({ code: "COURSE_PROGRESS_SAVE_FAILED" }, { status: 500 });
  }
  const completedCollectionIds = new Set([
    ...(completionResult.data ?? []).filter((row) => row.is_completed).map((row) => row.collection_id),
    ...(collectionProgressResult.data ?? []).filter((row) => row.is_completed).map((row) => row.collection_id),
  ]);
  const allCollectionsCompleted = courseCollectionIds.length > 0 &&
    courseCollectionIds.every((collectionId) => completedCollectionIds.has(collectionId));
  const collectionsCompletedAt = allCollectionsCompleted
    ? getCollectionsCompletedAt(courseCollectionIds, [
      ...(completionResult.data ?? []).map((row) => ({
        collectionId: row.collection_id,
        isCompleted: row.is_completed,
        completedAt: row.updated_at,
      })),
      ...(collectionProgressResult.data ?? []).map((row) => ({
        collectionId: row.collection_id,
        isCompleted: row.is_completed,
        completedAt: row.completed_at,
      })),
    ])
    : null;
  const nextReviewAt = getNextReviewAt(
    previousRounds,
    course.required_review_rounds,
    collectionsCompletedAt,
    previousProgress?.last_mix_completed_at ?? null,
  );
  if (!allCollectionsCompleted || !nextReviewAt || Date.now() < Date.parse(nextReviewAt)) {
    return NextResponse.json({ code: "REVIEW_NOT_AVAILABLE", nextReviewAt }, {
      status: 409,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  const isCompleted = allCollectionsCompleted && completedReviewRounds >= course.required_review_rounds;
  const now = new Date().toISOString();
  const { error: progressError } = await db.from("user_course_progress").upsert({
    user_id: user.id,
    course_id: course.id,
    completed_review_rounds: completedReviewRounds,
    is_completed: isCompleted,
    last_mix_completed_at: now,
    mix_position: 0,
    mix_phrase_ids: [],
    mix_phrase_memory: {},
    mix_results: [],
    mix_started_at: null,
    updated_at: now,
  }, { onConflict: "user_id,course_id" });
  if (progressError) {
    console.error("[api/course-review] Could not save course progress", { code: progressError.code });
    return NextResponse.json({ code: "COURSE_PROGRESS_SAVE_FAILED" }, { status: 500 });
  }
  return NextResponse.json({
    completedReviewRounds,
    isCompleted,
    lastMixCompletedAt: now,
    nextReviewAt: getNextReviewAt(
      completedReviewRounds,
      course.required_review_rounds,
      collectionsCompletedAt,
      now,
    ),
  });
}
