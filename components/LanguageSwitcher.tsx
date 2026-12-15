// components/LanguageSwitcher.tsx
"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useAuthState } from "@/context/AuthContext";
import { LANGUAGE_CODES, LEARNING_LANGUAGE_CODES, LANGUAGES, isLanguage, type Language } from "@/types/game";
import LanguageFlag from "@/components/LanguageFlag";

const HINT_SEEN_KEY = "lingo-clips:language-switcher-hint-seen";
const HINT_SEEN_EVENT = "lingo-language-switcher-hint-seen";

function subscribeToHintSeen(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(HINT_SEEN_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(HINT_SEEN_EVENT, onStoreChange);
  };
}

function isHintSeen() {
  try {
    return localStorage.getItem(HINT_SEEN_KEY) === "true";
  } catch {
    return false;
  }
}

function getServerHintDismissal() {
  return true;
}

type FieldProps = {
  id: string;
  label: string;
  value: Language;
  onChange: (language: Language) => void;
  options?: readonly Language[];
};

function LanguageField({ id, label, value, onChange, options = LANGUAGE_CODES }: FieldProps) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !fieldRef.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <div ref={fieldRef} className="relative space-y-1">
      <span id={`${id}-label`} className="text-xs font-medium text-muted-foreground">
        {label}
      </span>
      <div id={id}>
        <button type="button" aria-labelledby={`${id}-label`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)} className="flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-background px-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex items-center gap-2"><LanguageFlag code={value} />{LANGUAGES[value].nativeName}</span>
          <ChevronDown className={`size-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div role="listbox" aria-label={label} className="mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-background p-1 shadow-lg">
          {options.map((code) => (
            <button key={code} type="button" role="option" aria-selected={code === value} onClick={() => {
              if (isLanguage(code)) onChange(code);
              setOpen(false);
            }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted aria-selected:bg-muted">
              <LanguageFlag code={code} />{LANGUAGES[code].nativeName}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function LanguageSwitcher() {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const { userId, loading: authLoading } = useAuthState();
  const [dismissedInThisView, setDismissedInThisView] = useState(false);
  const hintSeen = useSyncExternalStore(subscribeToHintSeen, isHintSeen, getServerHintDismissal);
  const showHint = !authLoading && !userId && !hintSeen && !dismissedInThisView;
  const {
    t,
    uiLanguage,
    targetLanguage,
    sourceLanguage,
    setUiLanguage,
    setTargetLanguage,
    setSourceLanguage,
  } = useLanguage();

  useEffect(() => {
    if (!showHint) return;
    try {
      localStorage.setItem(HINT_SEEN_KEY, "true");
    } catch { /* The tooltip can still be dismissed for this visit. */ }
  }, [showHint]);

  function dismissHint() {
    setDismissedInThisView(true);
    try {
      localStorage.setItem(HINT_SEEN_KEY, "true");
    } catch { /* The hint remains dismissed for the current view. */ }
    window.dispatchEvent(new Event(HINT_SEEN_EVENT));
  }

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        menuRef.current?.removeAttribute("open");
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") menuRef.current?.removeAttribute("open");
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <div className="relative shrink-0">
      {/* The native details element provides disclosure behavior without JavaScript. */}
      <details ref={menuRef} className="relative shrink-0">
        <summary
          aria-describedby={showHint ? "language-switcher-hint" : undefined}
          onClick={dismissHint}
          className="flex h-8 cursor-pointer list-none items-center gap-0.5 rounded-md border border-border bg-background/50 px-1.5 text-sm outline-none hover:border-primary/40 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
        >
          <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
            <LanguageFlag code={targetLanguage} />
            <span aria-hidden="true">→</span>
            <LanguageFlag code={sourceLanguage} />
          </span>
          <ChevronDown className="size-3 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">{t("lang.settings")}: {LANGUAGES[targetLanguage].nativeName} → {LANGUAGES[sourceLanguage].nativeName}</span>
        </summary>

        <div className="fixed left-3 right-3 top-12 z-50 mx-auto w-auto max-w-xs space-y-3 rounded-xl border bg-background p-3 shadow-lg sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-64">
          <LanguageField
            id="lang-target"
            label={t("lang.target")}
            value={targetLanguage}
            onChange={setTargetLanguage}
          />
          <LanguageField
            id="lang-source"
            label={t("lang.source")}
            value={sourceLanguage}
            onChange={(language) => { if (language === "en" || language === "pl") setSourceLanguage(language); }}
            options={LEARNING_LANGUAGE_CODES}
          />
          <LanguageField id="lang-ui" label={t("lang.ui")} value={uiLanguage} onChange={setUiLanguage} />
        </div>
      </details>

      {showHint && (
        <span
          id="language-switcher-hint"
          role="tooltip"
          className="pointer-events-none absolute right-0 top-full z-[80] mt-2 w-64 rounded-md border bg-background px-3 py-2 text-xs leading-snug text-foreground shadow-lg"
        >
          {t("lang.switcherHint")}
        </span>
      )}
    </div>
  );
}
