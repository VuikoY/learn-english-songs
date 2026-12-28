"use client";

import { useLanguage } from "@/context/LanguageContext";

type Props = {
  visible: boolean;
  faded: boolean;
};

export default function KeyboardLayoutWarning({ visible, faded }: Props) {
  const { t } = useLanguage();

  if (!visible) return null;

  return (
    <p
      role="status"
      aria-live="polite"
      className={`mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-foreground transition-opacity duration-500 ${faded ? "opacity-0" : "opacity-100"}`}
    >
      {t("game.phraseMix.keyboardLayoutWarning")}
    </p>
  );
}
