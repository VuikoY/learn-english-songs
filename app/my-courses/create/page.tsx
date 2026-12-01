"use client";

import CourseBuilder from "@/components/courses/CourseBuilder";
import { useLanguage } from "@/context/LanguageContext";

export default function CreateCoursePage() {
  const { t } = useLanguage();
  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-3 py-5 sm:px-4">
      <h1 className="text-xl font-bold sm:text-2xl">{t("courses.createTitle")}</h1>
      <CourseBuilder />
    </main>
  );
}
