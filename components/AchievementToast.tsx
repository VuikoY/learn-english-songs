"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/dictionary";

const NAME_KEYS: Record<string, TranslationKey> = {
  "first-chord": "achievements.name.firstChord",
  "on-your-mark": "achievements.name.onYourMark",
  "steady-step": "achievements.name.steadyStep",
  "music-lover": "achievements.name.musicLover",
  polyglot: "achievements.name.polyglot",
  marathoner: "achievements.name.marathoner",
  "iron-habit": "achievements.name.ironHabit",
  "cinema-fan": "achievements.name.cinemaFan",
  "grammar-expert": "achievements.name.grammarExpert",
  producer: "achievements.name.producer",
  "word-architect": "achievements.name.wordArchitect",
  sniper: "achievements.name.sniper",
  sapper: "achievements.name.sapper",
  "night-owl": "achievements.name.nightOwl",
  "early-bird": "achievements.name.earlyBird",
  "weekend-english": "achievements.name.weekendEnglish",
  first_sprint: "achievements.name.firstSprint",
  quick_start: "achievements.name.quickStart",
  turbo_100: "achievements.name.turbo100",
  lightning_200: "achievements.name.lightning200",
  supersonic_200: "achievements.name.supersonic200",
  iron_focus: "achievements.name.ironFocus",
  legend_1k: "achievements.name.legend1k",
};

export default function AchievementToast() {
  const { t } = useLanguage();
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    function receive(event: Event) {
      const detail = (event as CustomEvent<string[]>).detail;
      if (!Array.isArray(detail) || detail.length === 0) return;
      setNames(detail.map((id) => t(NAME_KEYS[id] ?? "achievements.secretName")));
      window.setTimeout(() => setNames([]), 5000);
    }
    window.addEventListener("achievement-unlocked", receive);
    return () => window.removeEventListener("achievement-unlocked", receive);
  }, [t]);

  if (names.length === 0) return null;
  return (
    <Link
      href="/achievements"
      className="fixed bottom-4 left-1/2 z-[80] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-xl border border-amber-300/50 bg-card px-4 py-3 text-center text-sm font-medium shadow-xl"
    >
      {t("achievements.toast", { name: names.join(", ") })}
    </Link>
  );
}
