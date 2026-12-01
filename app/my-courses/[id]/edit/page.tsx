"use client";

import { useParams } from "next/navigation";
import CourseBuilder from "@/components/courses/CourseBuilder";
import { useLanguage } from "@/context/LanguageContext";

export default function EditCoursePage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLanguage();
  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-3 py-5 sm:px-4">
      <h1 className="text-xl font-bold sm:text-2xl">{t("courses.edit")}</h1>
      <CourseBuilder courseId={id} />
    </main>
  );
}
