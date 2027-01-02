"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";

const COOKIE_CONSENT_KEY = "lingomix:cookie-consent";

export default function CookieConsentBanner() {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setVisible(localStorage.getItem(COOKIE_CONSENT_KEY) === null);
      } catch {
        setVisible(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function saveConsent(value: "accepted" | "necessary") {
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, value);
    } catch {
      // The in-memory banner will still close for this visit.
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <aside
      role="dialog"
      aria-label={t("cookie.privacy")}
      className="fixed inset-x-0 bottom-0 z-[80] border-t border-border/70 bg-card/95 px-3 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur sm:bottom-3 sm:left-auto sm:right-3 sm:w-[min(420px,calc(100%-1.5rem))] sm:border sm:rounded-lg"
    >
      <p className="text-sm leading-5 text-foreground">
        {t("cookie.text")}{" "}
        <Link href="/privacy" className="font-medium text-primary underline underline-offset-4">
          {t("cookie.privacy")}
        </Link>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => saveConsent("accepted")}
          className="inline-flex min-h-9 items-center justify-center rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("cookie.accept")}
        </button>
        <button
          type="button"
          onClick={() => saveConsent("necessary")}
          className="inline-flex min-h-9 items-center justify-center rounded-md border border-border bg-secondary px-3 py-2 text-sm font-medium text-secondary-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("cookie.necessary")}
        </button>
      </div>
    </aside>
  );
}
