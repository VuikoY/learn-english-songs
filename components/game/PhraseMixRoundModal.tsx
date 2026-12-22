"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Globe, Play, Trophy, Video, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import { useAuthState } from "@/context/AuthContext";

type Props = {
  roundNumber: number;
  accuracy: number;
  wordsPassed: number;
  videoId: string;
  videoTitle: string;
  fallbackPreviews: VideoPreview[];
  hideModals: boolean;
  onContinue: () => void;
  onHideModalsChange: (hide: boolean) => void;
};

type VideoPreview = { videoId: string; title: string };

function VideoCard({ href, preview, children, className = "flex items-end" }: { href: string; preview: VideoPreview; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={`group relative h-20 overflow-hidden rounded-lg border p-3 text-left text-white ${className}`}>
      <span className="absolute inset-0 z-0 bg-gradient-to-br from-indigo-700 to-slate-900" />
      <img src={`https://i.ytimg.com/vi/${preview.videoId}/mqdefault.jpg`} alt={preview.title} loading="lazy" className="absolute inset-0 z-10 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />
      <span className="absolute inset-0 z-20 bg-black/55 transition group-hover:bg-black/40" />
      <span className="relative z-30 flex items-center gap-2 text-sm font-semibold">{children}</span>
    </Link>
  );
}

export default function PhraseMixRoundModal({ roundNumber, accuracy, wordsPassed, videoId, videoTitle, fallbackPreviews, hideModals, onContinue, onHideModalsChange }: Props) {
  const { t } = useLanguage();
  const { userId } = useAuthState();
  const [previewMedia, setPreviewMedia] = useState<VideoPreview[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/phrase-mix?action=previews", { signal: controller.signal })
      .then(async (response) => response.ok ? await response.json() as { previews?: unknown; videoIds?: unknown } : null)
      .then((data) => {
        if (Array.isArray(data?.previews)) {
          const previews = data.previews.flatMap((item): VideoPreview[] => {
            if (typeof item !== "object" || item === null || !("videoId" in item) || typeof item.videoId !== "string" || !/^[\w-]{11}$/u.test(item.videoId)) return [];
            return [{ videoId: item.videoId, title: "title" in item && typeof item.title === "string" ? item.title : item.videoId }];
          });
          if (previews.length) setPreviewMedia(previews);
          return;
        }
        if (Array.isArray(data?.videoIds)) {
          const previews = data.videoIds.flatMap((id): VideoPreview[] => typeof id === "string" && /^[\w-]{11}$/u.test(id) ? [{ videoId: id, title: id }] : []);
          if (previews.length) setPreviewMedia(previews);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  const catalogPreviews = [...new Map([...previewMedia, ...fallbackPreviews].filter((preview) => preview.videoId !== videoId).map((preview) => [preview.videoId, preview])).values()];
  const fallbackPreview = videoId ? { videoId, title: videoTitle || videoId } : null;
  const cardPreviews = [0, 1, 2].map((index) => catalogPreviews[index] ?? fallbackPreview).filter((preview): preview is VideoPreview => preview !== null);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={(event) => { if (event.target === event.currentTarget) onContinue(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="phrase-mix-round-title" className="relative w-full max-w-2xl space-y-3 rounded-xl border bg-card p-4 shadow-xl sm:p-5">
        <button type="button" onClick={onContinue} aria-label={t("game.closeResults")} title={t("game.closeResults")} className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" aria-hidden="true" /></button>
        <header className="pr-8">
          <h2 id="phrase-mix-round-title" className="text-xl font-semibold">{roundNumber === 1 ? t("game.phraseMix.round.title", { roundNumber }) : roundNumber === 2 ? t("game.phraseMix.round.guestTitle") : t("game.phraseMix.round.achievementTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{accuracy}% {t("game.phraseMix.round.accuracy").toLowerCase()} · {wordsPassed} {t("game.phraseMix.round.wordsPassed").toLowerCase()}</p>
        </header>
        <button type="button" onClick={onContinue} className="group relative flex h-28 w-full items-center overflow-hidden rounded-xl border text-left text-white shadow-sm transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:h-32">
          <span className="absolute inset-0 bg-gradient-to-br from-primary/80 to-slate-950" />
          <img src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt={videoTitle} className="absolute inset-0 z-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />
          <span className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/35" />
          <span className="relative flex items-center gap-4 px-5"><span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/20 ring-1 ring-white/40"><Play className="ml-0.5 size-6 fill-current" aria-hidden="true" /></span><span className="text-lg font-semibold">{t("game.phraseMix.round.continue")}</span></span>
        </button>
        {roundNumber === 1 && <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {cardPreviews[0] && <VideoCard href="/media" preview={cardPreviews[0]}><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-black/40"><Globe className="size-5" aria-hidden="true" /></span>{t("game.phraseMix.round.openMedia")}</VideoCard>}
          {cardPreviews[1] && <VideoCard href={userId ? "/dashboard" : "/auth"} preview={cardPreviews[1]} className="hidden items-center sm:flex"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-red-600 text-white"><Video className="size-5" aria-hidden="true" /></span><span className="min-w-0"><span className="block">{t("game.phraseMix.round.addYoutube")}</span>{!userId && <span className="mt-0.5 block text-xs font-normal text-white/80">{t("game.phraseMix.round.authRequired")}</span>}</span></VideoCard>}
          {cardPreviews[2] && <VideoCard href="/courses" preview={cardPreviews[2]}><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-black/40"><BookOpen className="size-5" aria-hidden="true" /></span>{t("game.phraseMix.round.openCourses")}</VideoCard>}
        </div>}
        {roundNumber === 2 && <div className="space-y-3"><p className="text-sm leading-relaxed text-muted-foreground">{t("game.phraseMix.round.guestDescription")}</p><div className="grid gap-2 sm:grid-cols-2"><Link href="/auth" className={buttonVariants()}>{t("game.phraseMix.round.signInGoogle")}</Link><Button variant="outline" onClick={onContinue}>{t("game.phraseMix.round.continueGuest")}</Button></div></div>}
        {roundNumber === 3 && <div className="space-y-3"><p className="text-sm leading-relaxed text-muted-foreground">{userId ? t("game.phraseMix.round.achievementDescription") : t("game.phraseMix.round.guestAchievementDescription")}</p><div className="grid gap-2 sm:grid-cols-2"><Link href={userId ? "/achievements" : "/auth"} className={buttonVariants({ variant: "outline" })}><Trophy className="mr-2 size-4" aria-hidden="true" />{userId ? t("game.phraseMix.round.viewAchievements") : t("game.phraseMix.round.signInAchievements")}</Link><Button onClick={onContinue}>{t("game.phraseMix.round.nextRound")}</Button></div></div>}
        <label className="flex items-center gap-2 border-t pt-3 text-sm text-muted-foreground"><input type="checkbox" checked={hideModals} onChange={(event) => onHideModalsChange(event.target.checked)} className="size-4 accent-primary" />{t("game.phraseMix.round.hideModals")}</label>
      </section>
    </div>
  );
}
