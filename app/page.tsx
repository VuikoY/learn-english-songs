import { randomInt } from "node:crypto";
import PhraseMixGame from "@/components/game/PhraseMixGame";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import PhraseMixSeoSection from "@/components/game/PhraseMixSeoSection";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DICTIONARY } from "@/lib/i18n/dictionary";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";
import RecommendedCourseCard from "@/components/courses/RecommendedCourseCard";
import DailyPlanCard from "@/components/DailyPlanCard";
import DailyPlanLauncher from "@/components/DailyPlanLauncher";

type SeoMedia = { youtubeId: string; title: string; contentType: string };

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const requestHeaders = await headers();
  const countryCode = requestHeaders.get("x-vercel-ip-country")
    ?? requestHeaders.get("cf-ipcountry")
    ?? requestHeaders.get("x-country-code")
    ?? undefined;
  const settings = getInitialLanguages({
    settingsCookie: cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value,
    uiLanguageCookie: cookieStore.get(UI_LANGUAGE_COOKIE)?.value,
    acceptLanguage: requestHeaders.get("accept-language") ?? undefined,
    countryCode,
  });
  const dictionary = DICTIONARY[settings.uiLanguage];
  return {
    title: dictionary["seo.metaTitle"],
    description: dictionary["seo.metaDescription"],
    robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
  };
}

export default async function HomePage() {
  const supabase = await createSupabaseServerClient();
  let media: SeoMedia[] = [];

  if (supabase) {
    const { data: mediaRows, error: mediaError } = await supabase
      .from("songs")
      .select("youtube_id,title,content_type")
      .eq("is_public", true)

      .order("created_at", { ascending: false })
      .limit(30);
    if (mediaError) console.error("[home] Could not load media previews.", { code: mediaError.code });
    media = (mediaRows ?? [])
      .filter((song) => /^[\w-]{11}$/u.test(song.youtube_id))
      .map((song) => ({ youtubeId: song.youtube_id, title: song.title, contentType: song.content_type ?? "other" }));

  }

  // Select all thumbnail groups on the server so the client hydrates the same media set.
  const shuffledPreviews = [...media];
  for (let index = shuffledPreviews.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [shuffledPreviews[index], shuffledPreviews[swapIndex]] = [shuffledPreviews[swapIndex], shuffledPreviews[index]];
  }
  const heroMedia = shuffledPreviews.slice(0, 1);
  const popularMedia = shuffledPreviews.slice(1, 7);
  const randomPreviewMedia = shuffledPreviews.slice(7, 10);
  const roundFallbackMedia = shuffledPreviews.slice(10, 13);

  return (
    <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4">
      <aside className="hidden xl:grid xl:col-start-1 xl:row-start-1 content-start gap-3"><DailyPlanCard /></aside>
      <div className="w-full min-w-0 max-w-3xl xl:col-start-2 xl:row-start-1 xl:justify-self-center"><DailyPlanLauncher /><PhraseMixGame fallbackPreviewMedia={roundFallbackMedia} /></div>
      <aside className="grid w-full min-w-0 content-start gap-3 xl:col-start-3 xl:row-start-1"><RecommendedCourseCard /></aside>
      <div className="xl:col-start-2 xl:col-span-1"><PhraseMixSeoSection heroMedia={heroMedia} popularMedia={popularMedia} randomPreviewMedia={randomPreviewMedia} /></div>
    </main>
  );
}
