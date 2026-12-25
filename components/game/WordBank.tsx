// components/game/WordBank.tsx
"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import type { BankItem } from "@/types/game";

type Props = {
  items: BankItem[];
  /** Called when a word is selected; the parent validates the answer. */
  /** Returns the correct bank item's ID when it should be revealed. */
  onPick: (item: BankItem) => string | null;
  disabled?: boolean;
  compact?: boolean;
  resetKey: string | number;
};

export default function WordBank({ items, onPick, disabled = false, compact = false, resetKey }: Props) {
  const { t } = useLanguage();
  const [eliminatedIds, setEliminatedIds] = useState<string[]>([]);

  useEffect(() => {
    setEliminatedIds([]);
  }, [resetKey]);

  return (
    <div className="rounded-xl border bg-card/95 p-2 shadow-lg backdrop-blur">
      <p className={`mb-2 text-center text-xs font-medium text-muted-foreground ${compact ? "hidden md:block" : ""}`}>{t("game.wordBank")}</p>

      <div className="flex flex-wrap justify-center gap-2">
        {items.map((item) => {
          const eliminated = eliminatedIds.includes(item.id);
          const unavailable = item.used || eliminated;
          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled || unavailable}
              onClick={() => {
                const revealedItemId = onPick(item);
                if (revealedItemId && !eliminatedIds.includes(revealedItemId)) {
                  setEliminatedIds((previous) => [...previous, revealedItemId]);
                }
              }}
              className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                item.used
                  ? "cursor-default bg-muted text-muted-foreground/50 line-through"
                  : eliminated
                    ? "cursor-default border-amber-300 bg-amber-50 text-amber-700 line-through dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                    : "bg-background hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0"
              }`}
            >
              {item.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
