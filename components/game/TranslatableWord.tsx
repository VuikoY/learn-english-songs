"use client";

import { useState, type ReactNode } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { requestTranslation } from "@/lib/translation";

const translationCache = new Map<string, string>();

type Props = {
  word: string;
  children: ReactNode;
  onWordClick?: () => void;
  hinted?: boolean;
  descriptionId?: string;
};

export default function TranslatableWord({ word, children, onWordClick, hinted = false, descriptionId }: Props) {
  const { t, sourceLanguage, targetLanguage } = useLanguage();
  const [translation, setTranslation] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggleTranslation() {
    if (translation) {
      setTranslation(null);
      return;
    }
    const cacheKey = `${sourceLanguage}:${targetLanguage}:${word.toLocaleLowerCase()}`;
    const cached = translationCache.get(cacheKey);
    if (cached) {
      setTranslation(cached);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await requestTranslation({ text: word, sourceLang: sourceLanguage, targetLang: targetLanguage });
      translationCache.set(cacheKey, result);
      setTranslation(result);
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : "translation_unavailable";
      setError(code === "invalid_request"
        ? t("lyrics.translationInvalid")
        : code === "unsupported_language"
          ? t("lyrics.translationUnsupported")
          : t("lyrics.translationError"));
    } finally {
      setLoading(false);
    }
  }

  const label = loading ? t("lyrics.translationLoading") : t("lyrics.translateWord", { word });

  return (
    <span className="inline">
      <button
        type="button"
        title={label}
        aria-label={label}
        aria-describedby={descriptionId}
        aria-expanded={Boolean(translation || error)}
        disabled={loading}
        onClick={() => {
          onWordClick?.();
          void toggleTranslation();
        }}
        className={`relative z-20 rounded-sm transition-all duration-300 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${hinted ? "ring-1 ring-dashed ring-primary/60 ring-offset-2 ring-offset-card animate-pulse" : ""}`}
      >
        {children}
      </button>
      {loading && <span className="ml-1 text-xs text-muted-foreground" role="status">{t("lyrics.translationLoading")}</span>}
      {translation && <span className="ml-1 text-sm font-normal text-muted-foreground" role="status">({translation})</span>}
      {error && <span className="ml-1 text-sm font-normal text-destructive" role="alert">({error})</span>}
    </span>
  );
}
