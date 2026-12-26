"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, Languages, Loader2, Play, Trash2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import HardcodedSubsToggle from "@/components/HardcodedSubsToggle";

export type EditableCollectionSnippet = {
  id: string;
  videoId: string;
  title: string;
  start: number;
  duration: number;
  text: string;
};

type Props = {
  snippet: EditableCollectionSnippet;
  collectionId?: string;
  onChange: (snippet: EditableCollectionSnippet) => void;
  onPlay: (snippet: EditableCollectionSnippet) => void;
  onRemove?: () => void;
  onDuplicate?: () => void;
  onCommit?: (snippet: EditableCollectionSnippet) => Promise<void> | void;
  removeBusy?: boolean;
  disabled?: boolean;
};

function roundToTenth(value: number): number {
  return Number(value.toFixed(1));
}

function roundDuration(value: number): number {
  return Math.max(0.1, roundToTenth(value));
}

const ITEM_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export default function CollectionSnippetRow({
  snippet,
  collectionId,
  onChange,
  onPlay,
  onRemove,
  onDuplicate,
  onCommit,
  removeBusy = false,
  disabled = false,
}: Props) {
  const { sourceLanguage, targetLanguage, t } = useLanguage();
  const [translation, setTranslation] = useState<{ expanded: boolean; loading: boolean; text?: string; error?: string; cached?: boolean }>({ expanded: false, loading: false });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [translationDraft, setTranslationDraft] = useState("");
  const [translationSaving, setTranslationSaving] = useState(false);
  const hoveredRef = useRef(false);
  const toggleTranslationRef = useRef<() => void>(() => undefined);

  async function commit(updated: EditableCollectionSnippet) {
    const rounded = { ...updated, start: roundToTenth(updated.start), duration: roundDuration(updated.duration) };
    onChange(rounded);
    if (!onCommit) return;
    if (!rounded.text.trim() || !Number.isFinite(rounded.start) || rounded.start < 0 ||
      !Number.isFinite(rounded.duration) || rounded.duration <= 0) {
      setSaveError(true);
      return;
    }
    setSaving(true);
    setSaveError(false);
    try {
      await onCommit(rounded);
      setTranslation({ expanded: false, loading: false });
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  async function toggleTranslation() {
    if (translation.expanded) {
      setTranslation((current) => ({ ...current, expanded: false }));
      return;
    }
    if (translation.text) {
      setTranslation((current) => ({ ...current, expanded: true }));
      return;
    }
    setTranslation({ expanded: true, loading: true });
    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: snippet.text, sourceLang: sourceLanguage, targetLang: targetLanguage, videoId: snippet.videoId }),
      });
      const result: unknown = await response.json().catch(() => null);
      const payload = typeof result === "object" && result !== null
        ? result as { translation?: unknown; error?: unknown; cached?: unknown }
        : null;
      if (!response.ok || typeof payload?.translation !== "string" || !payload.translation.trim()) {
        const code = typeof payload?.error === "string" ? payload.error : "";
        const error = code === "unsupported_language"
          ? t("lyrics.translationUnsupported")
          : code === "invalid_request" ? t("lyrics.translationInvalid") : t("lyrics.translationError");
        setTranslation({ expanded: true, loading: false, error });
        return;
      }
      setTranslation({ expanded: true, loading: false, text: payload.translation as string, cached: payload.cached === true });
      setTranslationDraft(payload.translation as string);
    } catch {
      setTranslation({ expanded: true, loading: false, error: t("lyrics.translationError") });
    }
  }

  useEffect(() => {
    toggleTranslationRef.current = () => { void toggleTranslation(); };
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!hoveredRef.current || event.key !== "ArrowRight" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest("input, textarea, select, button, a, [role=\"button\"]")) return;
      event.preventDefault();
      toggleTranslationRef.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="min-w-0 rounded-md border bg-background p-1" onMouseEnter={() => { hoveredRef.current = true; }} onMouseLeave={() => { hoveredRef.current = false; }}>
      <div className="grid grid-cols-[32px_64px_minmax(0,1fr)_32px_32px_32px] items-center gap-1.5 sm:grid-cols-[32px_64px_60px_minmax(80px,1fr)_60px_32px_32px_32px]">
        <button
          type="button"
          onClick={() => onPlay(snippet)}
          aria-label={t("collections.snippetPlay")}
          title={t("collections.snippetPlay")}
          disabled={disabled}
          className="order-1 flex size-8 items-center justify-center rounded-md border hover:bg-muted"
        >
          <Play className="size-4" aria-hidden="true" />
        </button>
        <Image
          src={`https://i.ytimg.com/vi/${snippet.videoId}/hqdefault.jpg`}
          alt={snippet.title}
          width={64}
          height={36}
          unoptimized
          className="order-2 h-9 w-16 rounded object-cover"
        />
        <label className="sr-only" htmlFor={`snippet-start-${snippet.id}`}>{t("collections.snippetStart")}</label>
        <input
          id={`snippet-start-${snippet.id}`}
          type="number"
          min="0"
          step="0.1"
          value={Number.isFinite(snippet.start) ? snippet.start : ""}
          onChange={(event) => onChange({ ...snippet, start: event.target.value ? Number(event.target.value) : Number.NaN })}
          onBlur={() => void commit(snippet)}
          disabled={saving || disabled}
          className="order-7 col-span-2 h-8 w-full min-w-0 rounded border bg-background px-1.5 text-sm sm:order-3 sm:col-span-1"
        />
        <label className="sr-only" htmlFor={`snippet-text-${snippet.id}`}>{t("collections.snippetText")}</label>
        <input
          id={`snippet-text-${snippet.id}`}
          type="text"
          value={snippet.text}
          maxLength={2000}
          onChange={(event) => {
            onChange({ ...snippet, text: event.target.value });
            setTranslation({ expanded: false, loading: false });
          }}
          onBlur={() => void commit(snippet)}
          disabled={saving || disabled}
          className="order-3 h-8 w-full min-w-0 rounded border bg-background px-2 text-sm"
        />
        <label className="sr-only" htmlFor={`snippet-duration-${snippet.id}`}>{t("collections.snippetDuration")}</label>
        <input
          id={`snippet-duration-${snippet.id}`}
          type="number"
          min="0.1"
          step="0.1"
          value={Number.isFinite(snippet.duration) ? snippet.duration : ""}
          onChange={(event) => onChange({ ...snippet, duration: event.target.value ? Number(event.target.value) : Number.NaN })}
          onBlur={() => void commit(snippet)}
          disabled={saving || disabled}
          className="order-8 col-span-4 h-8 w-full min-w-0 rounded border bg-background px-1.5 text-sm sm:order-5 sm:col-span-1"
        />
        {onDuplicate ? (
          <button
            type="button"
            onClick={onDuplicate}
            disabled={saving || disabled}
            aria-label={t("collections.snippetDuplicate")}
            title={t("collections.snippetDuplicate")}
            className="order-4 flex size-8 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-50 sm:order-6"
          >
            <Copy className="size-4" aria-hidden="true" />
          </button>
        ) : <span className="order-4 sm:order-6" />}
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            disabled={removeBusy || saving || disabled}
            aria-label={t("collections.snippetRemove")}
            title={t("collections.snippetRemove")}
            className="order-5 flex size-8 items-center justify-center rounded-md border text-muted-foreground hover:text-destructive disabled:opacity-50 sm:order-7"
          >
            {removeBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
          </button>
        ) : <span className="order-5 sm:order-7" />}
        <button
          type="button"
          onClick={() => void toggleTranslation()}
          aria-label={translation.loading ? t("lyrics.translationLoading") : translation.expanded ? t("lyrics.translationHide") : t("lyrics.translateLine")}
          title={translation.loading ? t("lyrics.translationLoading") : translation.expanded ? t("lyrics.translationHide") : t("lyrics.translateLine")}
          aria-expanded={translation.expanded}
          disabled={translation.loading || disabled}
          className="order-6 flex size-8 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-50 sm:order-8"
        >
          {translation.loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Languages className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {translation.expanded && (
        <div className="mt-1 rounded bg-muted/50 px-2 py-1.5 text-sm text-muted-foreground" aria-live="polite">
          {translation.error && <p role="alert" className="text-destructive">{translation.error}</p>}
          {collectionId && <div className="mt-2 flex gap-2"><input aria-label={t("lyrics.translateLine")} value={translationDraft || translation.text || ""} onChange={(event) => setTranslationDraft(event.target.value)} className={`h-8 min-w-0 flex-1 rounded border bg-background px-2 ${translation.cached ? "text-green-700 dark:text-green-400" : "text-foreground"}`}/><button type="button" disabled={translationSaving || !translationDraft.trim()} className="inline-flex h-8 items-center gap-1 rounded border px-2 text-foreground disabled:opacity-50" onClick={() => { void (async () => { setTranslationSaving(true); try { const response = await fetch(`/api/word-collections/${encodeURIComponent(collectionId)}/items`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: snippet.id, translation: translationDraft, targetLang: targetLanguage }) }); if (!response.ok) throw new Error("save_failed"); setTranslation({ expanded: true, loading: false, text: translationDraft.trim(), cached: true }); } catch { setSaveError(true); } finally { setTranslationSaving(false); } })(); }}>{translationSaving ? <Loader2 className="size-4 animate-spin" aria-hidden="true"/> : <Check className="size-4" aria-hidden="true"/>}{t("collections.saveTranslation")}</button></div>}
        </div>
      )}
      {collectionId && ITEM_ID_PATTERN.test(snippet.id) && <HardcodedSubsToggle videoId={snippet.videoId} collectionId={collectionId} itemId={snippet.id} />}
      {saveError && <p role="alert" className="mt-1 text-xs text-destructive">{t("collections.snippetUpdateError")}</p>}
    </div>
  );
}
