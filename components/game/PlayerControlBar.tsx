"use client";

import { Languages, Loader2, LockKeyhole, RotateCw, Settings, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TodayWordsLink } from "@/components/game/TrainingStatsBar";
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
  showShortcutHints?: boolean;
  compactMobile?: boolean;
  onActionPointerDown?: () => void;
  onTranslation: () => void;
  compactRail?: "left" | "right";
  onCompactSettings?: () => void;
  compactSettingsExpanded?: boolean;
  compactTodayDesktopVisible?: boolean;
};

function emphasizeShortcut(text: string, shortcut: string) {
  const index = text.indexOf(shortcut);
  if (index === -1) return text;

  return (
    <>
      {text.slice(0, index)}
      <strong className="font-bold text-foreground">{shortcut}</strong>
      {text.slice(index + shortcut.length)}
    </>
  );
}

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
  showShortcutHints = true,
  compactMobile = false,
  onActionPointerDown,
  onTranslation,
  compactRail,
  onCompactSettings,
  compactSettingsExpanded = false,
  compactTodayDesktopVisible = false,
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

  if (compactRail) {
    const isReplayRail = compactRail === "left";
    return (
      <div className="grid h-full grid-cols-1 grid-rows-[minmax(0,1fr)_36px] gap-0.5 max-md:w-9">
        <Button
          className="flex h-full w-9 flex-col justify-center gap-1 whitespace-normal border border-neutral-800 bg-neutral-900 px-0.5 py-1.5 text-center text-white hover:bg-neutral-800 hover:text-white"
          type="button"
          size="sm"
          variant="ghost"
          disabled={isReplayRail ? replayDisabled || replayLocked : translationDisabled || translationLoading}
          title={isReplayRail ? replayTitle : translationTitle}
          aria-label={isReplayRail ? replayTitle : translationTitle}
          aria-expanded={isReplayRail ? undefined : translationExpanded}
          onPointerDown={(event) => {
            if (!onActionPointerDown) return;
            event.preventDefault();
            onActionPointerDown();
          }}
          onClick={isReplayRail ? onReplay : onTranslation}
        >
          {isReplayRail ? (
            <span className="flex flex-col items-center gap-1" aria-hidden="true">
              <strong className="text-xs font-normal leading-none">1</strong>
              <Volume2 className="size-4" />
              <span className="h-0.5 w-5 rounded-full bg-current" />
              <RotateCw className="size-3.5" />
            </span>
          ) : (
            <span className="flex flex-col items-center gap-0.5" aria-hidden="true">
              <strong className="mb-0.5 text-xs font-normal leading-none">2</strong>
              <Languages className="size-4" />
            </span>
          )}
        </Button>
        <div className="flex h-9 items-end">
          {isReplayRail ? <TodayWordsLink compact compactDesktopVisible={compactTodayDesktopVisible} /> : (
            <Button type="button" size="sm" variant="ghost" className="size-9 min-h-9 w-9 rounded border border-neutral-800 bg-neutral-900 p-0 text-neutral-100 hover:bg-neutral-800 hover:text-white" aria-label={t("game.phraseMix.settings")} title={t("game.phraseMix.settings")} aria-expanded={compactSettingsExpanded} onClick={onCompactSettings}>
              <Settings className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={phraseMixLayout
      ? `w-full ${compactMobile ? "phrase-mix-desktop-controls hidden md:block" : "!mb-1"}`
      : "w-full"}
    >
      <div className={`flex w-full items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-900/80 px-2 py-1.5 text-neutral-100 ${compactMobile ? "max-md:py-0.5" : ""} ${phraseMixLayout ? "md:grid md:grid-cols-[auto_minmax(180px,1fr)_auto] md:px-3" : "sm:grid sm:grid-cols-[auto_minmax(180px,1fr)_auto] sm:px-3"}`}>
        <Button
          className={phraseMixLayout
            ? `h-9 min-h-[36px] gap-1.5 whitespace-nowrap px-2 text-white hover:text-white md:h-8 md:min-h-0 md:px-3 ${compactMobile ? "max-md:order-1 max-md:h-8 max-md:min-h-8" : ""}`
            : "h-9 min-h-[36px] min-w-[36px] w-9 gap-0 whitespace-nowrap px-0 text-white hover:text-white sm:h-8 sm:min-h-0 sm:min-w-0 sm:w-fit sm:gap-1.5 sm:px-3"}
          type="button"
          size="sm"
          variant="ghost"
          disabled={replayDisabled || replayLocked}
          title={replayTitle}
          aria-label={replayTitle}
          onPointerDown={(event) => {
            if (!onActionPointerDown) return;
            event.preventDefault();
            onActionPointerDown();
          }}
          onClick={onReplay}
        >
          {phraseMixLayout ? (
            <>
              {replayLocked && <LockKeyhole className="hidden size-4 shrink-0 md:inline-flex" aria-hidden="true" />}
              {t("game.phraseMix.listen")}
            </>
          ) : (
            <>
              {replayLocked && <LockKeyhole className="size-4 shrink-0" aria-hidden="true" />}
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
            ? `h-9 min-h-[36px] gap-1.5 whitespace-nowrap px-2 text-white hover:text-white md:h-8 md:min-h-0 md:px-3 ${compactMobile ? "max-md:order-3 max-md:h-8 max-md:min-h-8" : ""}`
            : "h-9 min-h-[36px] min-w-[36px] w-9 gap-0 whitespace-nowrap px-0 text-white hover:text-white sm:h-8 sm:min-h-0 sm:min-w-0 sm:w-auto sm:gap-1.5 sm:px-3"}
          type="button"
          size="sm"
          variant="ghost"
          title={translationTitle}
          aria-label={translationTitle}
          aria-expanded={translationExpanded}
          disabled={translationDisabled || translationLoading}
          onPointerDown={(event) => {
            if (!onActionPointerDown) return;
            event.preventDefault();
            onActionPointerDown();
          }}
          onClick={onTranslation}
        >
          {phraseMixLayout ? (
            t("game.phraseMix.translateLabel")
          ) : (
            <>
              <span className="hidden sm:inline">{t("game.phraseMix.translateLabel")}</span>
              {translationLoading
                ? <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                : <Languages className="size-4 shrink-0" aria-hidden="true" />}
            </>
          )}
        </Button>
        {phraseMixLayout && compactMobile && <TodayWordsLink compact compactDesktopVisible={compactTodayDesktopVisible} />}
      </div>
      {phraseMixLayout && showShortcutHints && (
        <div className="mt-1 hidden grid-cols-2 gap-2 text-xs leading-snug uppercase tracking-tight text-muted-foreground sm:grid md:grid-cols-[auto_minmax(180px,1fr)_auto]">
          <span className="min-w-0">{emphasizeShortcut(t("game.phraseMix.replayHint"), "1")}</span>
          <span aria-hidden="true" className="hidden md:block" />
          <span className="min-w-0 text-right">{emphasizeShortcut(t("game.phraseMix.translationHint"), "2")}</span>
        </div>
      )}
    </div>
  );
}
