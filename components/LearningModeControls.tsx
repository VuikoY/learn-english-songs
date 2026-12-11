"use client";

import { Keyboard, Puzzle, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import type { GameSettings } from "@/types/game";

type Props = {
  hideRead?: boolean;
  className?: string;
  view: "read" | "play";
  gameMode: GameSettings["mode"];
  firstLetterDisabled?: boolean;
  onRead: () => void;
  onGameMode: (mode: GameSettings["mode"]) => void;
};

export default function LearningModeControls({ hideRead = false, className, view, gameMode, firstLetterDisabled = false, onRead, onGameMode }: Props) {
  const { t } = useLanguage();

  return (
    <div className={`flex min-w-0 flex-col ${className ?? ""}`}>
      <div className={`${hideRead ? "grid-cols-2" : "grid-cols-3"} grid w-full min-w-0 gap-1.5 rounded-lg border bg-muted/40 p-1 sm:inline-flex sm:w-fit sm:grid-cols-none sm:flex-wrap sm:gap-1`} role="radiogroup" aria-label={t("game.mode.label")}>
          {!hideRead && <Button type="button" size="sm" className="flex h-auto min-h-[36px] w-full min-w-0 items-center justify-center gap-1 whitespace-normal px-1.5 py-1.5 text-center text-xs leading-tight sm:w-auto sm:gap-2 sm:px-3 sm:text-sm" variant={view === "read" ? "default" : "outline"} role="radio" aria-checked={view === "read"} onClick={onRead}>
            <ScrollText className="hidden size-4 shrink-0 sm:inline" aria-hidden="true" />{t("nav.read")}
          </Button>}
          <Button type="button" size="sm" className="flex h-auto min-h-[36px] w-full min-w-0 items-center justify-center gap-1 whitespace-normal px-1.5 py-1.5 text-center text-xs leading-tight sm:w-auto sm:gap-2 sm:px-3 sm:text-sm" variant={view === "play" && gameMode === "fill-blanks" ? "default" : "outline"} role="radio" aria-checked={view === "play" && gameMode === "fill-blanks"} onClick={() => onGameMode("fill-blanks")}>
            <Puzzle className="hidden size-4 shrink-0 sm:inline" aria-hidden="true" />{t("game.mode.fillBlanks")}
          </Button>
          <Button type="button" size="sm" disabled={firstLetterDisabled} title={firstLetterDisabled ? t("game.mode.firstLetter.activeRecallDisabled") : undefined} className={`flex h-auto min-h-[36px] w-full min-w-0 items-center justify-center gap-1 whitespace-normal px-1.5 py-1.5 text-center text-xs leading-tight sm:w-auto sm:gap-2 sm:px-3 sm:text-sm ${firstLetterDisabled ? "cursor-not-allowed opacity-50" : ""}`} variant={view === "play" && gameMode === "first-letter" ? "default" : "outline"} role="radio" aria-checked={view === "play" && gameMode === "first-letter"} onClick={() => onGameMode("first-letter")}>
            <Keyboard className="hidden size-4 shrink-0 sm:inline" aria-hidden="true" />{t("game.mode.firstLetter")}
          </Button>
      </div>
    </div>
  );
}
