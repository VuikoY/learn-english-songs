"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuthState } from "@/context/AuthContext";

type DailyWordCounterValue = {
  wordsToday: number | null;
  loadError: boolean;
  increaseId: number;
  incrementWordsToday: () => void;
};

const DailyWordCounterContext = createContext<DailyWordCounterValue | null>(null);
const GUEST_DAILY_WORD_COUNT_KEY = "lingo-clips:phrase-mix-guest-daily-count:v1";

function utcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function readGuestDailyWordCount(): number | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(GUEST_DAILY_WORD_COUNT_KEY) ?? "null");
    if (saved === null) return 0;
    if (
      typeof saved !== "object" || saved === null ||
      !("date" in saved) || typeof saved.date !== "string" ||
      !("wordsToday" in saved) || typeof saved.wordsToday !== "number" ||
      !Number.isInteger(saved.wordsToday) || saved.wordsToday < 0
    ) {
      throw new Error("INVALID_GUEST_DAILY_WORD_COUNT");
    }
    return saved.date === utcDateKey() ? saved.wordsToday : 0;
  } catch (error) {
    console.error("[daily-word-counter] Could not read guest daily word count.", error);
    return null;
  }
}

function saveGuestDailyWordCount(wordsToday: number): void {
  try {
    localStorage.setItem(GUEST_DAILY_WORD_COUNT_KEY, JSON.stringify({
      date: utcDateKey(),
      wordsToday,
    }));
  } catch (error) {
    console.error("[daily-word-counter] Could not save guest daily word count.", error);
  }
}

export function DailyWordCounterProvider({ children }: { children: ReactNode }) {
  const { userId, loading: authLoading } = useAuthState();
  const [dailyCount, setDailyCount] = useState<{ userId: string | null; wordsToday: number | null; loadError: boolean } | null>(null);
  const [increaseId, setIncreaseId] = useState(0);
  const pendingWordsRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);
  const guestWordsTodayRef = useRef<number | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!userId) {
      activeUserIdRef.current = null;
      pendingWordsRef.current = 0;
      let active = true;
      queueMicrotask(() => {
        if (!active) return;
        const wordsToday = readGuestDailyWordCount();
        guestWordsTodayRef.current = wordsToday;
        setDailyCount({ userId: null, wordsToday, loadError: wordsToday === null });
      });
      return () => { active = false; };
    }

    if (activeUserIdRef.current !== userId) {
      activeUserIdRef.current = userId;
      pendingWordsRef.current = 0;
    }

    const controller = new AbortController();
    let active = true;

    void (async () => {
      try {
        const response = await fetch("/api/learning-activity", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result: unknown = await response.json().catch(() => null);
        const payload = typeof result === "object" && result !== null
          ? result as { wordsToday?: unknown; error?: unknown }
          : null;
        if (
          !response.ok ||
          typeof payload?.wordsToday !== "number" ||
          !Number.isInteger(payload.wordsToday) ||
          payload.wordsToday < 0
        ) {
          throw new Error(typeof payload?.error === "string" ? payload.error : "ACTIVITY_LOOKUP_FAILED");
        }
        if (active) {
          setDailyCount({
            userId,
            wordsToday: payload.wordsToday + pendingWordsRef.current,
            loadError: false,
          });
          pendingWordsRef.current = 0;
        }
      } catch (error) {
        if (active && !controller.signal.aborted) {
          console.error("[daily-word-counter] Could not load today's word count.", error);
          setDailyCount({ userId, wordsToday: null, loadError: true });
        }
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, userId]);

  const incrementWordsToday = useCallback(() => {
    if (!userId) {
      const currentWordsToday = guestWordsTodayRef.current ?? readGuestDailyWordCount() ?? 0;
      const wordsToday = currentWordsToday + 1;
      guestWordsTodayRef.current = wordsToday;
      setIncreaseId((current) => current + 1);
      setDailyCount({ userId: null, wordsToday, loadError: false });
      saveGuestDailyWordCount(wordsToday);
      return;
    }
    pendingWordsRef.current += 1;
    setIncreaseId((current) => current + 1);
    setDailyCount((current) => current?.userId === userId && current.wordsToday !== null
      ? { ...current, wordsToday: current.wordsToday + 1 }
      : current);
  }, [userId]);

  const currentCount = dailyCount?.userId === userId ? dailyCount : null;
  return (
    <DailyWordCounterContext.Provider value={{
      wordsToday: currentCount?.wordsToday ?? null,
      loadError: currentCount?.loadError ?? false,
      increaseId,
      incrementWordsToday,
    }}>
      {children}
    </DailyWordCounterContext.Provider>
  );
}

export function useDailyWordCounter() {
  const context = useContext(DailyWordCounterContext);
  if (!context) throw new Error("useDailyWordCounter must be used within DailyWordCounterProvider.");
  return context;
}
