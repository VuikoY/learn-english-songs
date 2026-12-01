import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

type DatabaseClient = SupabaseClient<Database>;

export async function syncCompletedUserCourses(db: DatabaseClient, userId: string): Promise<void> {
  const { data: progressRows, error: progressError } = await db.from("user_course_progress")
    .select("course_id,completed_review_rounds")
    .eq("user_id", userId);
  if (progressError) throw new Error(`COURSE_PROGRESS_LOOKUP_FAILED:${progressError.code}`);
  if (!progressRows?.length) return;

  const courseIds = [...new Set(progressRows.map((row) => row.course_id))];
  const { data: courses, error: coursesError } = await db.from("courses")
    .select("id,required_review_rounds")
    .in("id", courseIds);
  if (coursesError) throw new Error(`COURSE_LOOKUP_FAILED:${coursesError.code}`);
  const courseById = new Map((courses ?? []).map((course) => [course.id, course]));
  const { data: units, error: unitsError } = await db.from("course_units")
    .select("id,course_id")
    .in("course_id", courseIds);
  if (unitsError) throw new Error(`COURSE_UNITS_LOOKUP_FAILED:${unitsError.code}`);
  const courseByUnitId = new Map((units ?? []).map((unit) => [unit.id, unit.course_id]));
  const unitIds = [...courseByUnitId.keys()];
  const { data: lessons, error: lessonsError } = unitIds.length
    ? await db.from("course_lessons").select("unit_id,collection_id").in("unit_id", unitIds)
    : { data: [], error: null };
  if (lessonsError) throw new Error(`COURSE_LESSONS_LOOKUP_FAILED:${lessonsError.code}`);

  const collectionsByCourse = new Map<string, Set<string>>();
  for (const lesson of lessons ?? []) {
    const courseId = courseByUnitId.get(lesson.unit_id);
    if (!courseId) continue;
    const collectionIds = collectionsByCourse.get(courseId) ?? new Set<string>();
    collectionIds.add(lesson.collection_id);
    collectionsByCourse.set(courseId, collectionIds);
  }
  const collectionIds = [...new Set([...collectionsByCourse.values()].flatMap((ids) => [...ids]))];
  if (!collectionIds.length) return;

  const [completionResult, collectionProgressResult] = await Promise.all([
    db.from("user_collection_completion").select("collection_id,is_completed").eq("user_id", userId).in("collection_id", collectionIds),
    db.from("user_collection_progress").select("collection_id,is_completed").eq("user_id", userId).in("collection_id", collectionIds),
  ]);
  if (completionResult.error) throw new Error(`COLLECTION_COMPLETION_LOOKUP_FAILED:${completionResult.error.code}`);
  if (collectionProgressResult.error) throw new Error(`COLLECTION_PROGRESS_LOOKUP_FAILED:${collectionProgressResult.error.code}`);
  const completedCollections = new Set([
    ...(completionResult.data ?? []).filter((row) => row.is_completed).map((row) => row.collection_id),
    ...(collectionProgressResult.data ?? []).filter((row) => row.is_completed).map((row) => row.collection_id),
  ]);
  const completeCourseIds = progressRows.flatMap((progress) => {
    const course = courseById.get(progress.course_id);
    const courseCollections = collectionsByCourse.get(progress.course_id);
    return course &&
      courseCollections?.size &&
      progress.completed_review_rounds >= course.required_review_rounds &&
      [...courseCollections].every((collectionId) => completedCollections.has(collectionId))
      ? [progress.course_id]
      : [];
  });
  if (!completeCourseIds.length) return;

  const { error: updateError } = await db.from("user_course_progress")
    .update({ is_completed: true, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .in("course_id", completeCourseIds);
  if (updateError) throw new Error(`COURSE_COMPLETION_UPDATE_FAILED:${updateError.code}`);
}
