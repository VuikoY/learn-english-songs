"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import { useAuthState } from "@/context/AuthContext";
import { isLearningLanguage, type LearningLanguage } from "@/types/game";
import { REVIEW_INTERVALS_DAYS } from "@/lib/courses/reviewSchedule";
import { ONBOARDING_COLLECTION_IDS } from "@/lib/onboarding-config";

type CollectionOption = { id: string; title: string };
type Lesson = { id?: string; collectionId: string; collectionTitle: string; customTitle: string };
type Unit = { id?: string; title: string; lessons: Lesson[] };

type CourseBuilderProps = { courseId?: string };

export default function CourseBuilder({ courseId }: CourseBuilderProps) {
  const router = useRouter();
  const { t, sourceLanguage, targetLanguage } = useLanguage();
  const { userId, role, loading: authLoading } = useAuthState();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [learningLanguage, setLearningLanguage] = useState<LearningLanguage>(sourceLanguage);
  const [isPublished, setIsPublished] = useState(false);
  const [requiredReviewRounds, setRequiredReviewRounds] = useState(3);
  const [structure, setStructure] = useState<"flat" | "units">("flat");
  const [units, setUnits] = useState<Unit[]>([{ title: "", lessons: [] }]);
  const [collections, setCollections] = useState<CollectionOption[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!userId || role !== "admin") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const collectionResponse = await fetch(`/api/word-collections?language=${encodeURIComponent(sourceLanguage)}`, { cache: "no-store" });
        const collectionPayload = await collectionResponse.json().catch(() => null) as { collections?: unknown } | null;
        if (!collectionResponse.ok || !Array.isArray(collectionPayload?.collections)) throw new Error("COLLECTIONS_FAILED");
        const onboardingIds = new Set(Object.values(ONBOARDING_COLLECTION_IDS));
        const options = collectionPayload.collections.flatMap((collection) =>
          typeof collection === "object" && collection !== null &&
          typeof (collection as Record<string, unknown>).id === "string" &&
          typeof (collection as Record<string, unknown>).title === "string" &&
          !onboardingIds.has((collection as { id: string }).id)
            ? [{ id: (collection as { id: string }).id, title: (collection as { title: string }).title }]
            : [],
        );
        if (active) setCollections(options);

        if (courseId) {
          const courseResponse = await fetch(`/api/courses/${encodeURIComponent(courseId)}`, { cache: "no-store" });
          const coursePayload = await courseResponse.json().catch(() => null) as { course?: Record<string, unknown> } | null;
          if (!courseResponse.ok || !coursePayload?.course) throw new Error("COURSE_FAILED");
          const course = coursePayload.course;
          if (!active) return;
          setTitle(String(course.title ?? ""));
          setDescription(String(course.description ?? ""));
          const pair = String(course.languagePair ?? `${sourceLanguage}:${targetLanguage}`).split(":");
          setLearningLanguage(isLearningLanguage(pair[0]) ? pair[0] : sourceLanguage);
          setIsPublished(course.isPublished === true);
          setRequiredReviewRounds(Number(course.requiredReviewRounds) || 3);
          const loadedUnits = Array.isArray(course.units) ? course.units as Record<string, unknown>[] : [];
          if (loadedUnits.length) {
            setStructure(loadedUnits.length === 1 && String(loadedUnits[0].title ?? "").trim() === "" ? "flat" : "units");
            setUnits(loadedUnits.map((unit) => ({
              id: typeof unit.id === "string" ? unit.id : undefined,
              title: typeof unit.title === "string" ? unit.title : "",
              lessons: Array.isArray(unit.lessons) ? (unit.lessons as Record<string, unknown>[]).map((lesson) => ({
                id: typeof lesson.id === "string" ? lesson.id : undefined,
                collectionId: String(lesson.collectionId ?? ""),
                collectionTitle: String(lesson.collectionTitle ?? ""),
                customTitle: typeof lesson.customTitle === "string" ? lesson.customTitle : "",
              })) : [],
            })));
          }
        }
      } catch (loadError) {
        console.error("[course-builder] Could not load course.", loadError);
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [authLoading, courseId, role, sourceLanguage, targetLanguage, userId]);

  function setFlatLessons(next: Lesson[]) {
    setUnits([{ title: "", lessons: next }]);
  }

  function addCollection(collection: CollectionOption, unitIndex: number) {
    setUnits((previous) => previous.map((unit, index) => index === unitIndex
      ? { ...unit, lessons: [...unit.lessons, { collectionId: collection.id, collectionTitle: collection.title, customTitle: "" }] }
      : unit));
  }

  function moveLesson(unitIndex: number, lessonIndex: number, direction: -1 | 1) {
    setUnits((previous) => previous.map((unit, index) => {
      if (index !== unitIndex) return unit;
      const nextIndex = lessonIndex + direction;
      if (nextIndex < 0 || nextIndex >= unit.lessons.length) return unit;
      const lessons = [...unit.lessons];
      [lessons[lessonIndex], lessons[nextIndex]] = [lessons[nextIndex], lessons[lessonIndex]];
      return { ...unit, lessons };
    }));
  }

  function moveUnit(unitIndex: number, direction: -1 | 1) {
    setUnits((previous) => {
      const nextIndex = unitIndex + direction;
      if (nextIndex < 0 || nextIndex >= previous.length) return previous;
      const next = [...previous];
      [next[unitIndex], next[nextIndex]] = [next[nextIndex], next[unitIndex]];
      return next;
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError(false);
    try {
      const response = await fetch(courseId ? `/api/courses/${encodeURIComponent(courseId)}` : "/api/courses", {
        method: courseId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          languagePair: `${learningLanguage}:${targetLanguage}`,
          isPublished,
          requiredReviewRounds,
          structure,
          units: structure === "flat" ? [{ title: "", lessons: units[0]?.lessons ?? [] }] : units,
        }),
      });
      if (!response.ok) throw new Error("COURSE_SAVE_FAILED");
      await response.json().catch(() => null);
      router.push("/my-courses");
    } catch (saveError) {
      console.error("[course-builder] Could not save course.", saveError);
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  const matchingCollections = collections.filter((collection) =>
    collection.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );

  if (authLoading || loading) {
    return <p className="text-sm text-muted-foreground">{t("courses.loading")}</p>;
  }
  if (!userId || role !== "admin") {
    return <p className="text-sm text-muted-foreground">{t("courses.loadError")}</p>;
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t("courses.name")}</span>
          <input className="w-full rounded-md border bg-background px-3 py-2" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} required />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t("courses.targetLanguage")}</span>
          <select className="w-full rounded-md border bg-background px-3 py-2" value={learningLanguage} onChange={(event) => setLearningLanguage(event.target.value as LearningLanguage)}>
            <option value="en">{t("courses.languageEnglish")}</option>
            <option value="pl">{t("courses.languagePolish")}</option>
          </select>
        </label>
      </div>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t("courses.description")}</span>
        <textarea className="min-h-24 w-full rounded-md border bg-background px-3 py-2" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t("courses.reviewRounds")}</span>
          <input className="w-full rounded-md border bg-background px-3 py-2" type="number" min={1} max={REVIEW_INTERVALS_DAYS.length} value={requiredReviewRounds} onChange={(event) => setRequiredReviewRounds(Number(event.target.value))} />
        </label>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input type="checkbox" checked={isPublished} onChange={(event) => setIsPublished(event.target.checked)} />
          <span>{isPublished ? t("courses.publish") : t("courses.unpublish")}</span>
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("courses.structure")}</legend>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={structure === "flat"} onClick={() => { setStructure("flat"); setUnits((previous) => [{ title: "", lessons: previous[0]?.lessons ?? [] }]); }} className={`rounded-md border px-3 py-2 text-sm ${structure === "flat" ? "border-primary bg-primary/10" : "hover:bg-muted"}`}>{t("courses.flat")}</button>
          <button type="button" aria-pressed={structure === "units"} onClick={() => { setStructure("units"); setUnits((previous) => previous.length ? previous : [{ title: "", lessons: [] }]); }} className={`rounded-md border px-3 py-2 text-sm ${structure === "units" ? "border-primary bg-primary/10" : "hover:bg-muted"}`}>{t("courses.units")}</button>
        </div>
      </fieldset>

      {structure === "units" && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{t("courses.structureOrderHint")}</p>
          {units.map((unit, unitIndex) => (
            <div key={unit.id ?? unitIndex} className="space-y-3 rounded-xl border p-3">
              <div className="flex items-center gap-2">
                <input className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm" value={unit.title} onChange={(event) => setUnits((previous) => previous.map((item, index) => index === unitIndex ? { ...item, title: event.target.value } : item))} placeholder={t("courses.unitTitle")} required />
                <Button type="button" variant="ghost" size="sm" aria-label={t("courses.moveUp")} onClick={() => moveUnit(unitIndex, -1)}><ArrowUp className="size-4" /></Button>
                <Button type="button" variant="ghost" size="sm" aria-label={t("courses.moveDown")} onClick={() => moveUnit(unitIndex, 1)}><ArrowDown className="size-4" /></Button>
                <Button type="button" variant="ghost" size="sm" aria-label={t("courses.remove")} onClick={() => setUnits((previous) => previous.filter((_, index) => index !== unitIndex))}><Trash2 className="size-4" /></Button>
              </div>
              {unit.lessons.map((lesson, lessonIndex) => (
                <div key={lesson.id ?? `${lesson.collectionId}-${lessonIndex}`} className="grid gap-2 rounded-md bg-muted/40 p-2 sm:grid-cols-[1fr_1fr_auto]">
                  <div className="self-center text-sm font-medium">{lesson.collectionTitle}</div>
                  <input className="rounded-md border bg-background px-2 py-1.5 text-sm" value={lesson.customTitle} onChange={(event) => setUnits((previous) => previous.map((item, index) => index === unitIndex ? { ...item, lessons: item.lessons.map((entry, lIndex) => lIndex === lessonIndex ? { ...entry, customTitle: event.target.value } : entry) } : item))} placeholder={t("courses.customTitle")} />
                  <div className="flex">
                    <Button type="button" variant="ghost" size="sm" aria-label={t("courses.moveUp")} onClick={() => moveLesson(unitIndex, lessonIndex, -1)}><ArrowUp className="size-4" /></Button>
                    <Button type="button" variant="ghost" size="sm" aria-label={t("courses.moveDown")} onClick={() => moveLesson(unitIndex, lessonIndex, 1)}><ArrowDown className="size-4" /></Button>
                    <Button type="button" variant="ghost" size="sm" aria-label={t("courses.remove")} onClick={() => setUnits((previous) => previous.map((item, index) => index === unitIndex ? { ...item, lessons: item.lessons.filter((_, lIndex) => lIndex !== lessonIndex) } : item))}><Trash2 className="size-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          ))}
          <Button type="button" variant="outline" onClick={() => setUnits((previous) => [...previous, { title: "", lessons: [] }])}>{t("courses.addUnit")}</Button>
        </div>
      )}

      <div className="space-y-2 rounded-xl border p-3">
        <label className="block space-y-1 text-sm">
          <span className="font-medium">{t("courses.searchCollections")}</span>
          <input className="w-full rounded-md border bg-background px-3 py-2" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {structure === "flat" ? (
          <div className="space-y-2">
            {(units[0]?.lessons ?? []).map((lesson, index) => (
              <div key={lesson.id ?? `${lesson.collectionId}-${index}`} className="flex items-center gap-2 rounded-md bg-muted/40 px-2 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{lesson.collectionTitle}</span>
                <Button type="button" variant="ghost" size="sm" aria-label={t("courses.moveUp")} onClick={() => moveLesson(0, index, -1)}><ArrowUp className="size-4" /></Button>
                <Button type="button" variant="ghost" size="sm" aria-label={t("courses.moveDown")} onClick={() => moveLesson(0, index, 1)}><ArrowDown className="size-4" /></Button>
                <Button type="button" variant="ghost" size="sm" aria-label={t("courses.remove")} onClick={() => setFlatLessons((units[0]?.lessons ?? []).filter((_, lessonIndex) => lessonIndex !== index))}><Trash2 className="size-4" /></Button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {matchingCollections.map((collection) => (
                <Button key={collection.id} type="button" variant="outline" size="sm" onClick={() => addCollection(collection, 0)}>{t("courses.addCollection")}: {collection.title}</Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">{t("courses.structureOrderHint")}</p>
            {matchingCollections.length ? (
              <div className="flex flex-wrap gap-2">
                {matchingCollections.map((collection) => (
                  <span key={collection.id} className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
                    {collection.title}
                    {units.map((unit, unitIndex) => (
                      <Button key={unitIndex} type="button" variant="ghost" size="sm" onClick={() => addCollection(collection, unitIndex)} title={unit.title || `${unitIndex + 1}`}>+{unitIndex + 1}</Button>
                    ))}
                  </span>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">{t("courses.noCollections")}</p>}
          </div>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{t("courses.saveError")}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || !title.trim()}>
          {saving && <Loader2 className="size-4 animate-spin" />}
          {saving ? t("courses.saving") : t("courses.save")}
        </Button>
        <Link href="/my-courses" className="inline-flex h-10 items-center justify-center rounded border border-border bg-card px-4 text-sm font-medium hover:bg-muted">{t("courses.myCourses")}</Link>
      </div>
    </form>
  );
}
