"use client";

import Link from "next/link";
import Image from "next/image";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";

type SeoMedia = { youtubeId: string; title: string; contentType: string };

export default function PhraseMixSeoSection({ heroMedia, popularMedia, randomPreviewMedia }: { heroMedia: SeoMedia[]; popularMedia: SeoMedia[]; randomPreviewMedia: SeoMedia[] }) {
  const { t } = useLanguage();
  const { userId } = useAuthState();
  const mediaTypeLabel = (contentType: string) => contentType === "music_video" ? t("seo.media.song") : contentType === "movie_clip" ? t("seo.media.movie") : t("seo.media.video");
  return (
    <section aria-labelledby="phrase-mix-seo-title" className="mt-8 w-full space-y-10 border-t pt-7 sm:mt-12 sm:pt-9">
      <section aria-labelledby="phrase-mix-seo-title" className="space-y-4">
        <h2 id="phrase-mix-seo-title" className="sr-only">{t("seo.modes.title")}</h2>
        <div className="grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
          <article className="space-y-2 md:col-span-3">
            <h2 className="text-lg font-semibold">{t("seo.catalog.title")}</h2>
            <Link href="/media" className="group relative flex min-h-48 w-full items-end overflow-hidden rounded-xl border bg-gradient-to-br from-indigo-800 to-slate-950 text-white shadow-sm sm:min-h-56">
              {heroMedia[0] && <Image src={`https://i.ytimg.com/vi/${heroMedia[0].youtubeId}/mqdefault.jpg`} alt={heroMedia[0].title} fill sizes="(min-width: 1280px) 960px, 100vw" unoptimized className="object-cover transition group-hover:scale-[1.02]" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
              <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/20" />
              <span className="relative z-10 max-w-3xl p-4 text-sm leading-relaxed text-white/90 sm:p-6 sm:text-base">{t("seo.catalog.description")}</span>
            </Link>
          </article>

          <article className="min-w-0 space-y-2">
            <h2 className="h-7 whitespace-nowrap text-base font-semibold leading-7">{t("seo.add.title")}</h2>
            <Link href={userId ? "/dashboard" : "/auth"} className="group relative flex h-48 min-w-0 shrink-0 flex-col overflow-hidden rounded-xl border bg-gradient-to-br from-neutral-950 via-red-950 to-neutral-800 p-3 text-white shadow-sm sm:h-64 sm:p-4">
              {randomPreviewMedia[2] && <Image src={`https://i.ytimg.com/vi/${randomPreviewMedia[2].youtubeId}/mqdefault.jpg`} alt={randomPreviewMedia[2].title} fill sizes="(min-width: 768px) 33vw, 100vw" unoptimized className="object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
              <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/25" />
              <span className="relative z-10 mt-auto flex flex-col">
                <span className="line-clamp-4 text-xs leading-4 text-white/90 sm:text-sm">{t("seo.add.description")}</span>
                {!userId && <span className="mt-1 text-[11px] font-medium text-white/80">{t("game.phraseMix.round.authRequired")}</span>}
              </span>
            </Link>
          </article>

          <article className="min-w-0 space-y-2">
            <h2 className="h-7 whitespace-nowrap text-base font-semibold leading-7">{t("seo.courses.title")}</h2>
            <Link href="/courses" className="group relative flex h-48 min-w-0 shrink-0 flex-col overflow-hidden rounded-xl border bg-gradient-to-br from-emerald-800 via-teal-950 to-slate-950 p-3 text-white shadow-sm sm:h-64 sm:p-4">
              {randomPreviewMedia[0] && <Image src={`https://i.ytimg.com/vi/${randomPreviewMedia[0].youtubeId}/mqdefault.jpg`} alt={randomPreviewMedia[0].title} fill sizes="(min-width: 768px) 33vw, 100vw" unoptimized className="object-cover transition group-hover:scale-[1.02]" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
              <span className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/65 to-black/25" />
              <span className="relative z-10 mt-auto line-clamp-6 text-xs leading-4 text-white/90 sm:text-sm">{t("seo.courses.description")}</span>
            </Link>
          </article>

          <article className="min-w-0 space-y-2">
            <h2 className="h-7 whitespace-nowrap text-base font-semibold leading-7">{t("seo.lists.title")}</h2>
            <Link href="/collections" className="group relative flex h-48 min-w-0 shrink-0 flex-col overflow-hidden rounded-xl border bg-gradient-to-br from-amber-900 to-slate-950 p-3 text-white shadow-sm sm:h-64 sm:p-4">
              {randomPreviewMedia[1] && <Image src={`https://i.ytimg.com/vi/${randomPreviewMedia[1].youtubeId}/mqdefault.jpg`} alt={randomPreviewMedia[1].title} fill sizes="(min-width: 768px) 33vw, 100vw" unoptimized className="object-cover transition group-hover:scale-[1.02]" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
              <span className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/70 to-black/30" />
              <span className="relative z-10 mt-auto line-clamp-6 text-xs leading-4 text-white/90 sm:text-sm">{t("seo.lists.description")}</span>
            </Link>
          </article>
        </div>
      </section>

      <section aria-labelledby="phrase-mix-how-title" className="space-y-4">
        <h2 id="phrase-mix-how-title" className="text-xl font-bold tracking-tight">{t("seo.how.title")}</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {(["listen", "recall", "progress"] as const).map((step, index) => <article key={step} className="rounded-xl border bg-card p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">{index + 1}</p><h3 className="mt-2 font-semibold">{t(`seo.step.${step}.title`)}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(`seo.step.${step}.body`)}</p>
          </article>)}
        </div>
      </section>

      {popularMedia.length > 0 && <section aria-labelledby="phrase-mix-popular-title" className="space-y-4">
        <h2 id="phrase-mix-popular-title" className="text-xl font-bold tracking-tight">{t("seo.popular.title")}</h2>
        <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 lg:grid-cols-3">
          {popularMedia.map((item) => <Link key={item.youtubeId} href={`/song/${item.youtubeId}`} className="group w-[260px] shrink-0 snap-start sm:w-auto sm:shrink">
            <article className="h-full overflow-hidden rounded-xl border bg-card transition hover:shadow-md">
              <div className="relative aspect-video overflow-hidden bg-gradient-to-br from-slate-700 to-indigo-950">
                <Image src={`https://i.ytimg.com/vi/${item.youtubeId}/mqdefault.jpg`} alt={item.title} fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 260px" unoptimized className="object-cover transition group-hover:scale-105" onError={(event) => { event.currentTarget.style.display = "none"; }} />
              </div>
              <div className="p-3"><h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5">{item.title}</h3><p className="mt-1 whitespace-nowrap text-xs text-muted-foreground">{mediaTypeLabel(item.contentType)}</p></div>
            </article>
          </Link>)}
        </div>
      </section>}

      <section aria-labelledby="phrase-mix-faq-title" className="space-y-4">
        <h2 id="phrase-mix-faq-title" className="text-xl font-bold tracking-tight">{t("seo.faq.title")}</h2>
        <div className="divide-y rounded-xl border bg-card px-4">
          {(["mix", "youtube", "courses"] as const).map((item) => <details key={item} className="group py-3">
            <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden"><h3 className="pr-6 font-semibold after:float-right after:content-['+'] group-open:after:content-['−']">{t(`seo.faq.${item}.q`)}</h3></summary>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`seo.faq.${item}.a`)}</p>
          </details>)}
        </div>
      </section>
    </section>
  );
}
