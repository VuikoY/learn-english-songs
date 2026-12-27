import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isLanguage, isLearningLanguage } from "@/types/game";
import { getCollectionsCompletedAt, getNextReviewAt, REVIEW_INTERVALS_DAYS } from "@/lib/courses/reviewSchedule";
import { calculateCourseProgress, normalizeCoursePhrase } from "@/lib/courses/courseProgress";
import { parseWordCollectionRefs } from "@/lib/wordCollectionRefs";

function slugify(value: string): string {
  const slug = value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "");
  return slug || "course";
}

async function getAccount(db: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>) {
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user || user.is_anonymous) return null;
  return user;
}

export async function GET(request: Request) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const account = await getAccount(db);
  const scope = new URL(request.url).searchParams.get("scope") ?? "public";
  if (scope !== "mine" && scope !== "public") {
    return NextResponse.json({ code: "INVALID_SCOPE" }, { status: 400 });
  }
  if (scope === "mine" && !account) {
    return NextResponse.json({ code: "AUTH_REQUIRED" }, { status: 401 });
  }
  if (scope === "mine" && account?.app_metadata?.role !== "admin") {
    return NextResponse.json({ code: "ADMIN_REQUIRED" }, { status: 403 });
  }

  let query = db.from("courses").select("id,slug,title,description,language_pair,is_published,required_review_rounds,created_at");
  query = scope === "mine" ? query.eq("author_id", account!.id) : query.eq("is_published", true);
  const { data: courses, error } = await query.order("created_at", { ascending: false });
  if (error) {
    console.error("[api/courses] Could not list courses", { code: error.code });
    return NextResponse.json({ code: "COURSES_FAILED" }, { status: 500 });
  }
  const courseIds = (courses ?? []).map((course) => course.id);
  const { data: units, error: unitsError } = courseIds.length
    ? await db.from("course_units").select("id,course_id,title,order").in("course_id", courseIds).order("order", { ascending: true })
    : { data: [], error: null };
  if (unitsError) {
    console.error("[api/courses] Could not load course units", { code: unitsError.code });
    return NextResponse.json({ code: "COURSES_FAILED" }, { status: 500 });
  }
  const unitIds = (units ?? []).map((unit) => unit.id);
  const { data: lessons, error: lessonsError } = unitIds.length
    ? await db.from("course_lessons").select("id,unit_id,collection_id,order,custom_title").in("unit_id", unitIds).order("order", { ascending: true })
    : { data: [], error: null };
  if (lessonsError) {
    console.error("[api/courses] Could not load course lessons", { code: lessonsError.code });
    return NextResponse.json({ code: "COURSES_FAILED" }, { status: 500 });
  }
  const collectionIds = [...new Set((lessons ?? []).map((lesson) => lesson.collection_id))];
  const { data: collections, error: collectionsError } = collectionIds.length
    ? await db.from("word_collections").select("id,title,source_language,items_jsonb").in("id", collectionIds)
    : { data: [], error: null };
  if (collectionsError) {
    console.error("[api/courses] Could not load course collection titles", { code: collectionsError.code });
    return NextResponse.json({ code: "COURSES_FAILED" }, { status: 500 });
  }
  const collectionTitles = new Map((collections ?? []).map((collection) => [collection.id, collection.title]));
  const collectionRefs = (collections ?? []).flatMap((collection) =>
    parseWordCollectionRefs(collection.items_jsonb).map((ref, index) => ({
      ...ref,
      collection_id: collection.id,
      language: collection.source_language,
      order: index,
    })),
  );
  const videoIds = [...new Set(collectionRefs.map((ref) => ref.video_id))];
  const transcriptAdmin = createSupabaseAdminClient();
  if (videoIds.length > 0 && !transcriptAdmin) {
    return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  const transcriptDb = transcriptAdmin ?? db;
  const [transcriptResult, songResult] = await Promise.all([
    videoIds.length
      ? transcriptDb.from("transcripts").select("video_id,language,lines_json").in("video_id", videoIds)
      : Promise.resolve({ data: [], error: null }),
    videoIds.length
      ? db.from("songs").select("id,youtube_id,thumbnail_url").in("youtube_id", videoIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (transcriptResult.error || songResult.error) {
    console.error("[api/courses] Could not load transcript-backed course phrases", { transcripts: transcriptResult.error?.code, songs: songResult.error?.code });
    return NextResponse.json({ code: "COURSES_FAILED" }, { status: 500 });
  }
  const songs = songResult.data ?? [];
  const songsById = new Map(songs.map((song) => [song.id, song]));
  const songsByVideoId = new Map(songs.map((song) => [song.youtube_id, song]));
  const collectionItems = collectionRefs.flatMap((ref) => {
    const transcript = (transcriptResult.data ?? []).find((row) => row.video_id === ref.video_id && row.language === ref.language);
    const line = Array.isArray(transcript?.lines_json)
      ? transcript.lines_json.find((candidate) =>
        typeof candidate === "object" && candidate !== null && !Array.isArray(candidate) &&
        "id" in candidate && candidate.id === ref.line_id,
      )
      : null;
    if (typeof line !== "object" || line === null || Array.isArray(line) || !("text" in line) || typeof line.text !== "string") return [];
    return [{
      collection_id: ref.collection_id,
      line_text: line.text,
      video_id: ref.video_id,
      song_id: songsByVideoId.get(ref.video_id)?.id ?? null,
      order: ref.order,
    }];
  });
  const phraseCounts = new Map<string, number>();
  const wordCounts = new Map<string, number>();
  const thumbnailVideoIds = new Map<string, string>();
  for (const item of collectionItems ?? []) {
    phraseCounts.set(item.collection_id, (phraseCounts.get(item.collection_id) ?? 0) + 1);
    wordCounts.set(
      item.collection_id,
      (wordCounts.get(item.collection_id) ?? 0) + (item.line_text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0),
    );
    if (!thumbnailVideoIds.has(item.collection_id)) {
      if (typeof item.video_id === "string" && item.video_id) {
        thumbnailVideoIds.set(item.collection_id, item.video_id);
      }
    }
  }
  const thumbnailUrls = new Map<string, string>();
  for (const item of collectionItems ?? []) {
    if (thumbnailUrls.has(item.collection_id)) continue;
    const directVideoId = typeof item.video_id === "string" ? item.video_id : null;
    const song = typeof item.song_id === "string" ? songsById.get(item.song_id) : null;
    const videoId = directVideoId ?? song?.youtube_id ?? thumbnailVideoIds.get(item.collection_id);
    if (videoId) {
      thumbnailUrls.set(item.collection_id, song?.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);
    }
  }

  const [completionResult, accuracyResult, courseProgressResult] = await Promise.all([
    account && collectionIds.length
      ? db.from("user_collection_completion").select("collection_id,is_completed,updated_at").eq("user_id", account.id).in("collection_id", collectionIds)
      : Promise.resolve({ data: [] as { collection_id: string; is_completed: boolean; updated_at: string }[], error: null }),
    account && collectionIds.length
      ? db.from("user_collection_progress").select("collection_id,accuracy,is_completed,completed_at").eq("user_id", account.id).in("collection_id", collectionIds)
      : Promise.resolve({ data: [] as { collection_id: string; accuracy: number; is_completed: boolean; completed_at: string | null }[], error: null }),
    account && courseIds.length
      ? db.from("user_course_progress").select("course_id,completed_review_rounds,is_completed,last_mix_completed_at,mix_position").eq("user_id", account.id).in("course_id", courseIds)
      : Promise.resolve({ data: [] as { course_id: string; completed_review_rounds: number; is_completed: boolean; last_mix_completed_at: string | null; mix_position: number }[], error: null }),
  ]);
  const progressError = completionResult.error ?? accuracyResult.error ?? courseProgressResult.error;
  if (progressError) {
    console.error("[api/courses] Could not load course progress", { code: progressError.code });
    return NextResponse.json({ code: "COURSES_FAILED" }, { status: 500 });
  }
  const completionByCollection = new Map((completionResult.data ?? []).map((row) => [row.collection_id, row.is_completed]));
  const completionRecords = [
    ...(completionResult.data ?? []).map((row) => ({
      collectionId: row.collection_id,
      isCompleted: row.is_completed,
      completedAt: row.updated_at,
    })),
    ...(accuracyResult.data ?? []).map((row) => ({
      collectionId: row.collection_id,
      isCompleted: row.is_completed,
      completedAt: row.completed_at,
    })),
  ];
  const accuracyByCollection = new Map<string, { sum: number; count: number; hasCompletedRun: boolean }>();
  for (const row of accuracyResult.data ?? []) {
    const current = accuracyByCollection.get(row.collection_id) ?? { sum: 0, count: 0, hasCompletedRun: false };
    current.sum += Number(row.accuracy);
    current.count += 1;
    current.hasCompletedRun ||= row.is_completed;
    accuracyByCollection.set(row.collection_id, current);
  }
  const courseProgressById = new Map((courseProgressResult.data ?? []).map((row) => [row.course_id, row]));

  return NextResponse.json({
    courses: (courses ?? []).map((course) => {
      const courseUnits = (units ?? []).filter((unit) => unit.course_id === course.id).map((unit) => ({
        id: unit.id,
        title: unit.title,
        order: unit.order,
        lessons: (lessons ?? []).filter((lesson) => lesson.unit_id === unit.id).map((lesson) => ({
          id: lesson.id,
          collectionId: lesson.collection_id,
          collectionTitle: collectionTitles.get(lesson.collection_id) ?? "",
          order: lesson.order,
          customTitle: lesson.custom_title,
          phraseCount: phraseCounts.get(lesson.collection_id) ?? 0,
          wordCount: wordCounts.get(lesson.collection_id) ?? 0,
          thumbnailUrl: thumbnailUrls.get(lesson.collection_id) ?? null,
          isCompleted: completionByCollection.get(lesson.collection_id) === true ||
            accuracyByCollection.get(lesson.collection_id)?.hasCompletedRun === true,
          averageAccuracy: accuracyByCollection.has(lesson.collection_id)
            ? Math.round(accuracyByCollection.get(lesson.collection_id)!.sum / accuracyByCollection.get(lesson.collection_id)!.count)
            : null,
        })),
      }));
      const courseLessons = courseUnits.flatMap((unit) => unit.lessons);
      const courseProgress = courseProgressById.get(course.id);
      const accuracyRows = courseLessons.flatMap((lesson) => {
        const accuracy = accuracyByCollection.get(lesson.collectionId);
        return accuracy ? [accuracy] : [];
      });
      const accuracyCount = accuracyRows.reduce((count, row) => count + row.count, 0);
      const averageAccuracy = accuracyCount
        ? Math.round(accuracyRows.reduce((sum, row) => sum + row.sum, 0) / accuracyCount)
        : null;
      const courseCollectionIds = [...new Set(courseLessons.map((lesson) => lesson.collectionId))];
      const collectionCount = courseCollectionIds.length;
      const completedCollections = courseCollectionIds.filter((collectionId) =>
        completionByCollection.get(collectionId) === true ||
        accuracyByCollection.get(collectionId)?.hasCompletedRun === true,
      ).length;
      const allCollectionsCompleted = collectionCount > 0 && completedCollections === collectionCount;
      const collectionsCompletedAt = allCollectionsCompleted
        ? getCollectionsCompletedAt(courseCollectionIds, completionRecords)
        : null;
      const completedReviewRounds = Math.min(courseProgress?.completed_review_rounds ?? 0, course.required_review_rounds);
      const normalizedPhrases = new Set(
        (collectionItems ?? [])
          .filter((item) =>
            courseCollectionIds.includes(item.collection_id) &&
            (Boolean(item.video_id) || Boolean(item.song_id && songsById.get(item.song_id)?.youtube_id)),
          )
          .map((item) => normalizeCoursePhrase(item.line_text))
          .filter(Boolean),
      );
      const completedPhraseCount = courseCollectionIds
        .filter((collectionId) =>
          completionByCollection.get(collectionId) === true ||
          accuracyByCollection.get(collectionId)?.hasCompletedRun === true,
        )
        .flatMap((collectionId) =>
          (collectionItems ?? [])
            .filter((item) => item.collection_id === collectionId)
            .map((item) => normalizeCoursePhrase(item.line_text))
            .filter(Boolean),
        )
        .filter((phrase, index, phrases) => normalizedPhrases.has(phrase) && phrases.indexOf(phrase) === index)
        .length;
      const progressPercent = calculateCourseProgress({
        phraseCount: normalizedPhrases.size,
        completedPhraseCount,
        requiredReviewRounds: course.required_review_rounds,
        completedReviewRounds,
      });
      const unitCount = courseUnits.filter((unit) => unit.title.trim()).length;
      return {
        id: course.id,
        slug: course.slug,
        title: course.title,
        description: course.description,
        languagePair: course.language_pair,
        isPublished: course.is_published,
        requiredReviewRounds: course.required_review_rounds,
        unitCount,
        collectionCount,
        phraseCount: normalizedPhrases.size,
        completedPhraseCount,
        wordCount: courseLessons.reduce((count, lesson) => count + lesson.wordCount, 0),
        thumbnailUrl: courseLessons.length
          ? thumbnailUrls.get(courseLessons[0].collectionId) ?? null
          : null,
        progressPercent,
        isCompleted: collectionCount > 0 &&
          allCollectionsCompleted &&
          (courseProgress?.completed_review_rounds ?? 0) >= course.required_review_rounds,
        allCollectionsCompleted,
        completedReviewRounds: courseProgress?.completed_review_rounds ?? 0,
        mixPosition: courseProgress?.mix_position ?? 0,
        collectionsCompletedAt,
        nextReviewAt: getNextReviewAt(
          courseProgress?.completed_review_rounds ?? 0,
          course.required_review_rounds,
          collectionsCompletedAt,
          courseProgress?.last_mix_completed_at ?? null,
        ),
        averageAccuracy,
        units: courseUnits,
      };
    }),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const account = await getAccount(db);
  if (!account) return NextResponse.json({ code: "AUTH_REQUIRED" }, { status: 401 });
  if (account.app_metadata?.role !== "admin") return NextResponse.json({ code: "ADMIN_REQUIRED" }, { status: 403 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const languagePair = typeof body?.languagePair === "string" ? body.languagePair.trim() : "";
  const isPublished = body?.isPublished === true;
  const requiredReviewRounds = body?.requiredReviewRounds === undefined
    ? 3
    : Number(body.requiredReviewRounds);
  const structure = body?.structure === "units" ? "units" : "flat";
  const units = Array.isArray(body?.units) ? body.units : [];
  if (!title || title.length > 80 || description.length > 2000 || !languagePair || languagePair.length > 40 ||
    !Number.isInteger(requiredReviewRounds) || requiredReviewRounds < 1 || requiredReviewRounds > REVIEW_INTERVALS_DAYS.length) {
    return NextResponse.json({ code: "INVALID_COURSE" }, { status: 400 });
  }
  if (structure === "flat" && units.length > 1) {
    return NextResponse.json({ code: "INVALID_COURSE_STRUCTURE" }, { status: 400 });
  }
  if (structure === "units" && units.length < 1) {
    return NextResponse.json({ code: "INVALID_COURSE_STRUCTURE" }, { status: 400 });
  }

  const pair = languagePair.split(":");
  if (pair.length !== 2 || !isLearningLanguage(pair[0]) || !isLanguage(pair[1])) {
    return NextResponse.json({ code: "INVALID_LANGUAGE_PAIR" }, { status: 400 });
  }

  const normalizedUnits = units.length ? units : [{ title: "", lessons: [] }];
  const normalizedLessons = normalizedUnits.flatMap((unit) =>
    typeof unit === "object" && unit !== null && Array.isArray((unit as Record<string, unknown>).lessons)
      ? (unit as { lessons: unknown[] }).lessons
      : [],
  );
  const collectionIds = normalizedLessons.flatMap((lesson) =>
    typeof lesson === "object" && lesson !== null && typeof (lesson as Record<string, unknown>).collectionId === "string"
      ? [(lesson as { collectionId: string }).collectionId]
      : [],
  );
  if (collectionIds.some((id) => !/^[0-9a-f-]{36}$/iu.test(id))) {
    return NextResponse.json({ code: "INVALID_LESSON" }, { status: 400 });
  }
  if (collectionIds.length) {
    const { data: accessibleCollections, error } = await db
      .from("word_collections")
      .select("id,user_id,is_public")
      .in("id", [...new Set(collectionIds)]);
    if (error) return NextResponse.json({ code: "COURSE_LESSONS_FAILED" }, { status: 500 });
    if (!accessibleCollections?.every((collection) => collection.is_public || collection.user_id === account.id)) {
      return NextResponse.json({ code: "INVALID_LESSON" }, { status: 400 });
    }
  }

  const baseSlug = slugify(title);
  let slug = baseSlug;
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const { data: existing } = await db.from("courses").select("id").eq("slug", slug).maybeSingle();
    if (!existing) break;
    slug = `${baseSlug}-${suffix}`;
  }

  const { data: course, error: courseError } = await db.from("courses").insert({
    slug,
    title,
    description,
    language_pair: languagePair,
    author_id: account.id,
    is_published: isPublished,
    required_review_rounds: requiredReviewRounds,
  }).select("id,slug,title").single();
  if (courseError || !course) {
    console.error("[api/courses] Could not create course", { code: courseError?.code });
    return NextResponse.json({ code: "COURSE_CREATE_FAILED" }, { status: 500 });
  }

  for (let unitIndex = 0; unitIndex < normalizedUnits.length; unitIndex += 1) {
    const unitInput = normalizedUnits[unitIndex] as Record<string, unknown>;
    const unitTitle = structure === "units" && typeof unitInput.title === "string" ? unitInput.title.trim() : "";
    if (structure === "units" && (!unitTitle || unitTitle.length > 80)) {
      await db.from("courses").delete().eq("id", course.id);
      return NextResponse.json({ code: "INVALID_COURSE_STRUCTURE" }, { status: 400 });
    }
    const { data: unit, error: unitError } = await db.from("course_units").insert({
      course_id: course.id,
      title: unitTitle,
      order: unitIndex,
    }).select("id").single();
    if (unitError || !unit) {
      await db.from("courses").delete().eq("id", course.id);
      return NextResponse.json({ code: "COURSE_CREATE_FAILED" }, { status: 500 });
    }
    const lessonInputs = Array.isArray(unitInput.lessons) ? unitInput.lessons : [];
    for (let lessonIndex = 0; lessonIndex < lessonInputs.length; lessonIndex += 1) {
      const lesson = lessonInputs[lessonIndex] as Record<string, unknown>;
      const collectionId = typeof lesson.collectionId === "string" ? lesson.collectionId : "";
      const customTitle = typeof lesson.customTitle === "string" ? lesson.customTitle.trim() : "";
      if (!collectionId) continue;
      const { error: lessonError } = await db.from("course_lessons").insert({
        unit_id: unit.id,
        collection_id: collectionId,
        order: lessonIndex,
        custom_title: customTitle || null,
      });
      if (lessonError) {
        await db.from("courses").delete().eq("id", course.id);
        return NextResponse.json({ code: "COURSE_CREATE_FAILED" }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ course: { id: course.id, slug: course.slug, title: course.title } }, { status: 201 });
}
