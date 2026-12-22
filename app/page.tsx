import { randomInt } from "node:crypto";
import PhraseMixGame from "@/components/game/PhraseMixGame";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import PhraseMixSeoSection from "@/components/game/PhraseMixSeoSection";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DICTIONARY } from "@/lib/i18n/dictionary";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";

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
      .is("broken_at", null)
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
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6">
      <div className="w-full max-w-3xl"><PhraseMixGame fallbackPreviewMedia={roundFallbackMedia} /></div>
      <PhraseMixSeoSection heroMedia={heroMedia} popularMedia={popularMedia} randomPreviewMedia={randomPreviewMedia} />
    </main>
  );
}
