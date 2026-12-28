"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";

type Course = {
  id: string;
  title: string;
  description: string;
  languagePair: string;
  isPublished: boolean;
  requiredReviewRounds: number;
  units: { id: string; title: string; lessons: unknown[] }[];
};

export default function MyCoursesPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const { userId, role, loading: authLoading } = useAuthState();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!userId || role !== "admin") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false);
      router.replace("/");
      return;
    }
    let active = true;
    setLoading(true);
    setError(false);
    void (async () => {
      try {
        const response = await fetch("/api/courses?scope=mine", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as { courses?: Course[] } | null;
        if (!response.ok || !Array.isArray(payload?.courses)) throw new Error("COURSES_FAILED");
        if (active) setCourses(payload.courses);
      } catch (loadError) {
        console.error("[my-courses] Could not load courses.", loadError);
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [authLoading, role, router, userId]);

  async function togglePublished(course: Course) {
    if (busyId) return;
    setBusyId(course.id);
    setError(false);
    try {
      const response = await fetch(`/api/courses/${encodeURIComponent(course.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: course.title,
          description: course.description,
          languagePair: course.languagePair,
          isPublished: !course.isPublished,
          requiredReviewRounds: course.requiredReviewRounds,
          structure: course.units.length === 1 && course.units[0].title === "" ? "flat" : "units",
          units: course.units.map((unit) => ({ title: unit.title, lessons: unit.lessons })),
        }),
      });
      if (!response.ok) throw new Error("COURSE_VISIBILITY_FAILED");
      setCourses((previous) => previous.map((item) => item.id === course.id ? { ...item, isPublished: !item.isPublished } : item));
    } catch (toggleError) {
      console.error("[my-courses] Could not change course visibility.", toggleError);
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  async function removeCourse(course: Course) {
    if (!window.confirm(t("courses.deleteConfirm", { title: course.title })) || busyId) return;
    setBusyId(course.id);
    setError(false);
    try {
      const response = await fetch(`/api/courses/${encodeURIComponent(course.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("COURSE_DELETE_FAILED");
      setCourses((previous) => previous.filter((item) => item.id !== course.id));
    } catch (deleteError) {
      console.error("[my-courses] Could not delete course.", deleteError);
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-3 py-5 sm:px-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold sm:text-2xl">{t("courses.myCourses")}</h1>
        {role === "admin" && <Link href="/my-courses/create" className="inline-flex h-10 items-center justify-center rounded bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90">{t("courses.create")}</Link>}
      </div>
      {authLoading || loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{t("courses.loading")}</p>
      ) : !userId || role !== "admin" ? (
        <p className="text-sm text-muted-foreground">{t("courses.loadError")}</p>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">{t("courses.loadError")}</p>
      ) : courses.length === 0 ? (
        <p className="rounded-xl border p-5 text-sm text-muted-foreground">{t("courses.empty")}</p>
      ) : (
        <div className="grid gap-3">
          {courses.map((course) => (
            <article key={course.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold">{course.title}</h2>
                  {course.description && <p className="mt-1 text-sm text-muted-foreground">{course.description}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">{course.languagePair} · {course.units.reduce((count, unit) => count + (unit.lessons?.length ?? 0), 0)} lessons</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={busyId === course.id} onClick={() => void togglePublished(course)}>
                    {course.isPublished ? t("courses.unpublish") : t("courses.publish")}
                  </Button>
                  <Link href={`/my-courses/${course.id}/edit`} aria-label={t("courses.edit")} className="inline-flex size-8 items-center justify-center rounded text-sm hover:bg-muted"><Pencil className="size-4" /></Link>
                  <Button type="button" variant="ghost" size="sm" aria-label={t("courses.delete")} disabled={busyId === course.id} onClick={() => void removeCourse(course)}><Trash2 className="size-4" /></Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
