import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isLanguage, isLearningLanguage } from "@/types/game";
import { REVIEW_INTERVALS_DAYS } from "@/lib/courses/reviewSchedule";

type Context = { params: Promise<{ courseIdentifier: string }> };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export async function GET(_request: Request, { params }: Context) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const { courseIdentifier: courseId } = await params;
  if (!UUID_PATTERN.test(courseId)) return NextResponse.json({ code: "INVALID_COURSE" }, { status: 400 });
  const { data: { user } } = await db.auth.getUser();
  const account = user && !user.is_anonymous ? user : null;
  const { data: course, error } = await db
    .from("courses")
    .select("id,slug,title,description,language_pair,author_id,is_published,required_review_rounds")
    .eq("id", courseId)
    .maybeSingle();
  if (error) return NextResponse.json({ code: "COURSE_LOAD_FAILED" }, { status: 500 });
  if (!course || (!course.is_published && course.author_id !== account?.id)) {
    return NextResponse.json({ code: "COURSE_NOT_FOUND" }, { status: 404 });
  }
  const { data: units } = await db.from("course_units").select("id,title,order").eq("course_id", courseId).order("order", { ascending: true });
  const unitIds = (units ?? []).map((unit) => unit.id);
  const { data: lessons } = unitIds.length
    ? await db.from("course_lessons").select("id,unit_id,collection_id,order,custom_title").in("unit_id", unitIds).order("order", { ascending: true })
    : { data: [] };
  const collectionIds = [...new Set((lessons ?? []).map((lesson) => lesson.collection_id))];
  const { data: collections } = collectionIds.length
    ? await db.from("word_collections").select("id,title").in("id", collectionIds)
    : { data: [] };
  const collectionTitles = new Map((collections ?? []).map((collection) => [collection.id, collection.title]));

  return NextResponse.json({
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
      description: course.description,
      languagePair: course.language_pair,
      isPublished: course.is_published,
      requiredReviewRounds: course.required_review_rounds,
      units: (units ?? []).map((unit) => ({
        id: unit.id,
        title: unit.title,
        order: unit.order,
        lessons: (lessons ?? []).filter((lesson) => lesson.unit_id === unit.id).map((lesson) => ({
          id: lesson.id,
          collectionId: lesson.collection_id,
          collectionTitle: collectionTitles.get(lesson.collection_id) ?? "",
          order: lesson.order,
          customTitle: lesson.custom_title,
        })),
      })),
    },
  });
}

export async function PATCH(request: Request, { params }: Context) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user || user.is_anonymous) return NextResponse.json({ code: "AUTH_REQUIRED" }, { status: 401 });
  if (user.app_metadata?.role !== "admin") return NextResponse.json({ code: "ADMIN_REQUIRED" }, { status: 403 });
  const { courseIdentifier: courseId } = await params;
  if (!UUID_PATTERN.test(courseId)) return NextResponse.json({ code: "INVALID_COURSE" }, { status: 400 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const languagePair = typeof body?.languagePair === "string" ? body.languagePair.trim() : "";
  const requiredReviewRounds = Number(body?.requiredReviewRounds);
  const isPublished = body?.isPublished === true;
  const structure = body?.structure === "units" ? "units" : "flat";
  const units = Array.isArray(body?.units) ? body.units : [];
  if (!title || title.length > 80 || description.length > 2000 || !languagePair || languagePair.length > 40 ||
    !Number.isInteger(requiredReviewRounds) || requiredReviewRounds < 1 || requiredReviewRounds > REVIEW_INTERVALS_DAYS.length) {
    return NextResponse.json({ code: "INVALID_COURSE" }, { status: 400 });
  }
  const pair = languagePair.split(":");
  if (pair.length !== 2 || !isLearningLanguage(pair[0]) || !isLanguage(pair[1])) {
    return NextResponse.json({ code: "INVALID_LANGUAGE_PAIR" }, { status: 400 });
  }

  const { data: owned } = await db.from("courses").select("id").eq("id", courseId).eq("author_id", user.id).maybeSingle();
  if (!owned) return NextResponse.json({ code: "COURSE_NOT_FOUND" }, { status: 404 });

  const normalizedUnits = units.length ? units : [{ title: "", lessons: [] }];
  if ((structure === "flat" && normalizedUnits.length > 1) ||
    (structure === "units" && normalizedUnits.length < 1)) {
    return NextResponse.json({ code: "INVALID_COURSE_STRUCTURE" }, { status: 400 });
  }

  const lessonInputs = normalizedUnits.flatMap((unit) =>
    typeof unit === "object" && unit !== null && Array.isArray((unit as Record<string, unknown>).lessons)
      ? (unit as { lessons: unknown[] }).lessons
      : [],
  );
  const collectionIds = lessonInputs.flatMap((lesson) =>
    typeof lesson === "object" && lesson !== null && typeof (lesson as Record<string, unknown>).collectionId === "string"
      ? [(lesson as { collectionId: string }).collectionId]
      : [],
  );
  if (collectionIds.length) {
    const { data: collections } = await db.from("word_collections").select("id,user_id,is_public").in("id", [...new Set(collectionIds)]);
    if (!collections?.every((collection) => collection.is_public || collection.user_id === user.id)) {
      return NextResponse.json({ code: "INVALID_LESSON" }, { status: 400 });
    }
  }

  const { error: updateError } = await db.from("courses").update({
    title,
    description,
    language_pair: languagePair,
    is_published: isPublished,
    required_review_rounds: requiredReviewRounds,
    updated_at: new Date().toISOString(),
  }).eq("id", courseId).eq("author_id", user.id);
  if (updateError) return NextResponse.json({ code: "COURSE_UPDATE_FAILED" }, { status: 500 });

  await db.from("course_units").delete().eq("course_id", courseId);
  for (let unitIndex = 0; unitIndex < normalizedUnits.length; unitIndex += 1) {
    const unitInput = normalizedUnits[unitIndex] as Record<string, unknown>;
    const unitTitle = structure === "units" && typeof unitInput.title === "string" ? unitInput.title.trim() : "";
    if (structure === "units" && (!unitTitle || unitTitle.length > 80)) {
      return NextResponse.json({ code: "INVALID_COURSE_STRUCTURE" }, { status: 400 });
    }
    const { data: unit, error: unitError } = await db.from("course_units").insert({
      course_id: courseId,
      title: unitTitle,
      order: unitIndex,
    }).select("id").single();
    if (unitError || !unit) return NextResponse.json({ code: "COURSE_UPDATE_FAILED" }, { status: 500 });
    const lessons = Array.isArray(unitInput.lessons) ? unitInput.lessons : [];
    for (let lessonIndex = 0; lessonIndex < lessons.length; lessonIndex += 1) {
      const lesson = lessons[lessonIndex] as Record<string, unknown>;
      const collectionId = typeof lesson.collectionId === "string" ? lesson.collectionId : "";
      if (!collectionId) continue;
      const customTitle = typeof lesson.customTitle === "string" ? lesson.customTitle.trim() : "";
      const { error: lessonError } = await db.from("course_lessons").insert({
        unit_id: unit.id,
        collection_id: collectionId,
        order: lessonIndex,
        custom_title: customTitle || null,
      });
      if (lessonError) return NextResponse.json({ code: "COURSE_UPDATE_FAILED" }, { status: 500 });
    }
  }
  return NextResponse.json({ courseId });
}

export async function DELETE(_request: Request, { params }: Context) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user || user.is_anonymous) return NextResponse.json({ code: "AUTH_REQUIRED" }, { status: 401 });
  if (user.app_metadata?.role !== "admin") return NextResponse.json({ code: "ADMIN_REQUIRED" }, { status: 403 });
  const { courseIdentifier: courseId } = await params;
  if (!UUID_PATTERN.test(courseId)) return NextResponse.json({ code: "INVALID_COURSE" }, { status: 400 });
  const { error } = await db.from("courses").delete().eq("id", courseId).eq("author_id", user.id);
  if (error) return NextResponse.json({ code: "COURSE_DELETE_FAILED" }, { status: 500 });
  return NextResponse.json({ success: true });
}
