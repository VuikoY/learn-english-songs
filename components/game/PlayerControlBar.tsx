"use client";

import { ArrowUpDown, Globe, Loader2, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";

type Props = {
  replayDisabled?: boolean;
  replayLocked?: boolean;
  onReplay: () => void;
  accuracy: number;
  progressPercent: number;
  progressLabel: string;
  compactProgressLabel: string;
  progressAriaLabel: string;
  mistakeCount?: number;
  translationLoading?: boolean;
  translationExpanded?: boolean;
  translationDisabled?: boolean;
  phraseMixLayout?: boolean;
  onTranslation: () => void;
};

export default function PlayerControlBar({
  replayDisabled = false,
  replayLocked = false,
  onReplay,
  accuracy,
  progressPercent,
  progressLabel,
  compactProgressLabel,
  progressAriaLabel,
  mistakeCount = 0,
  translationLoading = false,
  translationExpanded = false,
  translationDisabled = false,
  phraseMixLayout = false,
  onTranslation,
}: Props) {
  const { t } = useLanguage();
  const replayTitle = phraseMixLayout
    ? t("game.phraseMix.listen")
    : replayLocked
      ? t("game.mode.firstLetter.activeRecallDisabled")
      : t("game.replay");
  const translationTitle = translationLoading
    ? t("lyrics.translationLoading")
    : translationExpanded
      ? t("lyrics.translationHide")
      : t("lyrics.translateLine");

  return (
    <div className={phraseMixLayout ? "w-full !mb-1" : "w-full"}>
      <div className={`flex w-full items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-900/80 px-2 py-1.5 text-neutral-100 ${phraseMixLayout ? "md:grid md:grid-cols-[auto_minmax(180px,1fr)_auto] md:px-3" : "sm:grid sm:grid-cols-[auto_minmax(180px,1fr)_auto] sm:px-3"}`}>
        <Button
          className={phraseMixLayout
            ? "h-9 min-h-[36px] gap-1.5 whitespace-nowrap px-2 text-white hover:text-white md:h-8 md:min-h-0 md:px-3"
            : "h-9 min-h-[36px] min-w-[36px] w-9 gap-0 whitespace-nowrap px-0 text-white hover:text-white sm:h-8 sm:min-h-0 sm:min-w-0 sm:w-fit sm:gap-1.5 sm:px-3"}
          type="button"
          size="sm"
          variant="ghost"
          disabled={replayDisabled || replayLocked}
          title={replayTitle}
          aria-label={replayTitle}
          onClick={onReplay}
        >
          {phraseMixLayout ? (
            <>
              {replayLocked
                ? <LockKeyhole className="hidden size-4 shrink-0 md:inline-flex" aria-hidden="true" />
                : <ArrowUpDown className="hidden size-4 shrink-0 md:inline-flex" aria-hidden="true" />}
              {t("game.phraseMix.listen")}
            </>
          ) : (
            <>
              {replayLocked ? <LockKeyhole className="size-4 shrink-0" aria-hidden="true" /> : <ArrowUpDown className="size-4 shrink-0" aria-hidden="true" />}
              <span className="hidden sm:inline">{t("game.replay")}</span>
            </>
          )}
        </Button>

        <div className={`${phraseMixLayout ? "hidden md:flex" : "flex"} min-w-0 items-center gap-2`}>
          <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold tabular-nums sm:text-sm" aria-label={`${t("game.accuracy")}: ${accuracy}%`}>
            <span aria-hidden="true">🎯</span>{accuracy}%
          </span>
          <div
            role="progressbar"
            aria-label={progressAriaLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.max(0, Math.min(100, progressPercent))}
            className="hidden h-2 min-w-12 flex-1 overflow-hidden rounded-full bg-neutral-700 sm:block"
          >
            <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, progressPercent))}%` }} />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="hidden whitespace-nowrap text-xs font-medium tabular-nums sm:inline">{progressLabel}</span>
            <span className="whitespace-nowrap text-[11px] font-medium tabular-nums sm:hidden">{compactProgressLabel}</span>
            <span
              role="img"
              className="flex shrink-0 gap-1"
              aria-label={t("game.mistakesRemaining", { count: Math.max(0, 2 - mistakeCount) })}
            >
              {[0, 1].map((index) => (
                <span
                  key={index}
                  aria-hidden="true"
                  className={`block size-2.5 rounded-full border border-neutral-300/70 transition-colors ${index < Math.min(2, mistakeCount) ? "bg-red-500 border-red-500" : "bg-neutral-800"}`}
                />
              ))}
            </span>
          </div>
        </div>

        <Button
          className={phraseMixLayout
            ? "h-9 min-h-[36px] gap-1.5 whitespace-nowrap px-2 text-white hover:text-white md:h-8 md:min-h-0 md:px-3"
            : "h-9 min-h-[36px] min-w-[36px] w-9 gap-0 whitespace-nowrap px-0 text-white hover:text-white sm:h-8 sm:min-h-0 sm:min-w-0 sm:w-auto sm:gap-1.5 sm:px-3"}
          type="button"
          size="sm"
          variant="ghost"
          title={translationTitle}
          aria-label={translationTitle}
          aria-expanded={translationExpanded}
          disabled={translationDisabled || translationLoading}
          onClick={onTranslation}
        >
          {phraseMixLayout ? (
            <>
              <span className="hidden md:inline" aria-hidden="true">→</span>
              {t("game.phraseMix.translateLabel")}
            </>
          ) : (
            <>
              <span className="hidden sm:inline">{t("game.phraseMix.translateLabel")}</span>
              {translationLoading
                ? <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                : <Globe className="size-4 shrink-0" aria-hidden="true" />}
            </>
          )}
        </Button>
      </div>
      {phraseMixLayout && (
        <div className="mt-1 hidden grid-cols-[auto_minmax(180px,1fr)_auto] gap-2 px-3 md:grid">
          <span className="hidden items-center text-[10px] leading-none uppercase tracking-wider text-muted-foreground md:flex">{t("game.phraseMix.replayHint")}</span>
          <span aria-hidden="true" />
          <span className="hidden items-center text-[10px] leading-none uppercase tracking-wider text-muted-foreground md:flex">{t("game.phraseMix.translationHint")}</span>
        </div>
      )}
    </div>
  );
}
