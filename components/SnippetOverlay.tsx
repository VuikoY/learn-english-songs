"use client";

import { useLanguage } from "@/context/LanguageContext";
import { useVideoVisibility } from "@/context/VideoVisibilityContext";

type Props = {
  isPlaying: boolean;
  hasPlayed: boolean;
  hasHardcodedSubs?: boolean;
  onActivate: (hideVideo: boolean) => void;
};

export default function SnippetOverlay({ isPlaying, hasPlayed, hasHardcodedSubs = false, onActivate }: Props) {
  const { t } = useLanguage();
  const { hideVideoOverride } = useVideoVisibility();
  const hideVideo = hideVideoOverride ?? hasHardcodedSubs;
  const label = isPlaying && !hideVideo
    ? t("collections.pauseSnippet")
    : hasPlayed
      ? t("collections.replaySnippetHint")
      : t("collections.playSnippetHint");

  return (
    <button
      type="button"
      onClick={() => onActivate(hideVideo)}
      aria-label={label}
      className={`absolute inset-x-0 z-10 cursor-pointer select-none touch-manipulation text-white ${hideVideo ? "top-[35px] bottom-11 bg-black/20 backdrop-blur-[7px] sm:top-11" : `top-[35px] bottom-[35px] sm:top-11 sm:bottom-11 ${isPlaying ? "bg-transparent" : "bg-black/40"}`}`}
    >
      {(!isPlaying || hideVideo) && <span className="absolute inset-x-0 bottom-0 text-center whitespace-nowrap text-xs sm:bottom-16 sm:text-sm">
          {hasPlayed ? t("collections.replaySnippetHint") : t("collections.playSnippetHint")} <kbd className="rounded border border-white/60 bg-black/30 px-1.5 py-0.5 font-mono text-[0.7em]">1</kbd>
        </span>}
    </button>
  );
}
