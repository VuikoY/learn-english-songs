"use client";

import CourseBuilder from "@/components/courses/CourseBuilder";
import { useLanguage } from "@/context/LanguageContext";
import { useAuthState } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function CreateCoursePage() {
  const { t } = useLanguage();
  const router = useRouter();
  const { role, loading } = useAuthState();
  useEffect(() => {
    if (!loading && role !== "admin") router.replace("/");
  }, [loading, role, router]);
  if (loading || role !== "admin") return null;
  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-3 py-5 sm:px-4">
      <h1 className="text-xl font-bold sm:text-2xl">{t("courses.createTitle")}</h1>
      <CourseBuilder />
    </main>
  );
}
