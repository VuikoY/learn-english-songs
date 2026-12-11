"use client";

import Link from "next/link";
import { BookOpen, Globe, Play, Trophy, Video, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import { useAuthState } from "@/context/AuthContext";

type Props = {
  roundNumber: number;
  accuracy: number;
  wordsPassed: number;
  hideModals: boolean;
  onContinue: () => void;
  onHideModalsChange: (hide: boolean) => void;
};

export default function PhraseMixRoundModal({
  roundNumber,
  accuracy,
  wordsPassed,
  hideModals,
  onContinue,
  onHideModalsChange,
}: Props) {
  const { t } = useLanguage();
  const { userId } = useAuthState();

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onContinue();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="phrase-mix-round-title"
        className="relative max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl border bg-card p-5 shadow-xl"
      >
        <button
          type="button"
          onClick={onContinue}
          aria-label={t("game.closeResults")}
          title={t("game.closeResults")}
          className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>

        <header className="pr-8">
          <h2 id="phrase-mix-round-title" className="text-xl font-semibold">
            {roundNumber === 1
              ? t("game.phraseMix.round.title", { roundNumber })
              : roundNumber === 2
                ? t("game.phraseMix.round.guestTitle")
                : t("game.phraseMix.round.achievementTitle")}
          </h2>
        </header>

        <dl className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-lg border p-2.5">
            <dt className="text-xs text-muted-foreground">{t("game.phraseMix.round.accuracy")}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{accuracy}%</dd>
          </div>
          <div className="rounded-lg border p-2.5">
            <dt className="text-xs text-muted-foreground">{t("game.phraseMix.round.wordsPassed")}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{wordsPassed}</dd>
          </div>
        </dl>

        {roundNumber === 1 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button className="min-h-20 justify-start gap-3 whitespace-normal text-left" onClick={onContinue}>
              <Play className="size-5 shrink-0" aria-hidden="true" />
              <span>{t("game.phraseMix.round.continue")}</span>
            </Button>
            <Link href="/media" className={buttonVariants({ variant: "outline", className: "min-h-20 justify-start gap-3 whitespace-normal text-left" })}>
              <Globe className="size-5 shrink-0" aria-hidden="true" />
              <span>{t("game.phraseMix.round.openMedia")}</span>
            </Link>
            <Link href="/courses" className={buttonVariants({ variant: "outline", className: "min-h-20 justify-start gap-3 whitespace-normal text-left" })}>
              <BookOpen className="size-5 shrink-0" aria-hidden="true" />
              <span>{t("game.phraseMix.round.openCourses")}</span>
            </Link>
            <Link href="/dashboard" className={buttonVariants({ variant: "outline", className: "min-h-20 justify-start gap-3 whitespace-normal text-left" })}>
              <Video className="size-5 shrink-0" aria-hidden="true" />
              <span>{t("game.phraseMix.round.addYoutube")}</span>
            </Link>
          </div>
        )}

        {roundNumber === 2 && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-muted-foreground">{t("game.phraseMix.round.guestDescription")}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link href="/auth" className={buttonVariants()}>
                {t("game.phraseMix.round.signInGoogle")}
              </Link>
              <Button variant="outline" onClick={onContinue}>
                {t("game.phraseMix.round.continueGuest")}
              </Button>
            </div>
          </div>
        )}

        {roundNumber === 3 && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-muted-foreground">
              {userId
                ? t("game.phraseMix.round.achievementDescription")
                : t("game.phraseMix.round.guestAchievementDescription")}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link href={userId ? "/achievements" : "/auth"} className={buttonVariants({ variant: "outline" })}>
                <Trophy className="mr-2 size-4" aria-hidden="true" />
                {userId ? t("game.phraseMix.round.viewAchievements") : t("game.phraseMix.round.signInAchievements")}
              </Link>
              <Button onClick={onContinue}>
                {t("game.phraseMix.round.nextRound")}
              </Button>
            </div>
          </div>
        )}

        <label className="flex items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={hideModals}
            onChange={(event) => onHideModalsChange(event.target.checked)}
            className="size-4 accent-primary"
          />
          {t("game.phraseMix.round.hideModals")}
        </label>
      </section>
    </div>
  );
}
