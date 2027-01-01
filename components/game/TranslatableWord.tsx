"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/context/LanguageContext";
import { requestTranslation } from "@/lib/translation";
import { addUnknownWord } from "@/lib/game/unknownWords";

const translationCache = new Map<string, string>();

type Props = {
  word: string;
  children: ReactNode;
  onWordClick?: () => void;
  hinted?: boolean;
  descriptionId?: string;
  videoId?: string;
  lineId?: string;
};

export default function TranslatableWord({ word, children, onWordClick, hinted = false, descriptionId, videoId, lineId }: Props) {
  const { t, sourceLanguage, targetLanguage } = useLanguage();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [translation, setTranslation] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 8, top: 8 });
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error" | "sign-in">("idle");
  const cleanedWord = word.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popoverWidth = 288;
      const popoverHeight = popoverRef.current?.offsetHeight ?? 144;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const left = Math.max(8, Math.min(rect.left + rect.width / 2 - popoverWidth / 2, viewportWidth - popoverWidth - 8));
      const below = rect.bottom + 8;
      const top = below + popoverHeight <= viewportHeight - 8
        ? below
        : Math.max(8, rect.top - popoverHeight - 8);
      setPosition({ left, top });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, translation, loading, error, saveState]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popoverRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  async function toggleTranslation() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setSaveState("idle");
    if (translation) return;
    const cacheKey = `${sourceLanguage}:${targetLanguage}:${cleanedWord.toLocaleLowerCase()}`;
    const cached = translationCache.get(cacheKey);
    if (cached) {
      setTranslation(cached);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await requestTranslation({ text: cleanedWord, sourceLang: sourceLanguage, targetLang: targetLanguage });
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

  async function saveUnknownWord() {
    if (!videoId || !lineId) {
      setSaveState("error");
      return;
    }
    setSaveState("saving");
    const result = await addUnknownWord(videoId, lineId, cleanedWord);
    if (result.error?.message === "AUTH_REQUIRED") setSaveState("sign-in");
    else if (result.error) setSaveState("error");
    else {
      setSaveState("saved");
      if (result.data?.added) {
        window.dispatchEvent(new CustomEvent("lingomix-unknown-word-counts-changed", {
          detail: {
            total_count: result.data.total_count,
            due_count: result.data.due_count,
            resolved_unknown_words_count: result.data.resolved_unknown_words_count,
          },
        }));
      }
    }
  }

  const label = loading ? t("lyrics.translationLoading") : t("lyrics.translateWord", { word });

  return (
    <span className="inline">
      <button
        ref={buttonRef}
        type="button"
        title={label}
        aria-label={label}
        aria-describedby={descriptionId}
        aria-expanded={open}
        onClick={() => {
          onWordClick?.();
          void toggleTranslation();
        }}
        className={`relative z-20 rounded-sm transition-all duration-300 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${hinted ? "ring-1 ring-dashed ring-primary/60 ring-offset-2 ring-offset-card animate-pulse" : ""}`}
      >
        {children}
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={t("lyrics.translateWord", { word: cleanedWord })}
          className="fixed z-[100] w-72 rounded-lg border border-border bg-popover px-3 py-2.5 text-foreground shadow-xl"
          style={{ left: position.left, top: position.top }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold leading-tight">{cleanedWord}</p>
              {loading && <p className="mt-1 text-sm text-muted-foreground" role="status">{t("lyrics.translationLoading")}</p>}
              {translation && <p className="mt-1 text-sm text-muted-foreground" role="status">{translation}</p>}
              {error && <p className="mt-1 text-sm text-destructive" role="alert">{error}</p>}
            </div>
          </div>
          <button
            type="button"
            disabled={saveState === "saving" || saveState === "saved" || !videoId || !lineId}
            className="mt-2 inline-flex h-8 w-full items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-default disabled:opacity-70"
            onClick={() => void saveUnknownWord()}
          >
            {saveState === "saving"
              ? t("lyrics.addToLearningSaving")
              : saveState === "saved"
                ? t("lyrics.addToLearningAdded")
                : t("lyrics.addToLearning")}
          </button>
          {saveState === "error" && <p className="mt-1 text-xs text-destructive" role="alert">{t("lyrics.addToLearningError")}</p>}
          {saveState === "sign-in" && <p className="mt-1 text-xs text-muted-foreground" role="status">{t("lyrics.addToLearningSignIn")}</p>}
        </div>,
        document.body,
      )}
    </span>
  );
}
