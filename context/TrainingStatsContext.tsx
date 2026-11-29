"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuthState } from "@/context/AuthContext";

type Records = { date: string; dailyBest: number; allTimeBest: number };
type TrainingStatsValue = {
  currentStreak: number;
  dailyBest: number;
  allTimeBest: number;
  recordFlash: boolean;
  loading: boolean;
  error: boolean;
  recordCorrectAnswer: () => Promise<boolean>;
  resetCurrentStreak: () => void;
};

const GUEST_RECORDS_KEY = "lingo-clips:phrase-mix-records:v1";
const emptyRecords = (): Records => ({ date: new Date().toISOString().slice(0, 10), dailyBest: 0, allTimeBest: 0 });
const TrainingStatsContext = createContext<TrainingStatsValue | null>(null);

function readGuestRecords(): Records {
  const date = new Date().toISOString().slice(0, 10);
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(GUEST_RECORDS_KEY) ?? "null");
    if (typeof parsed === "object" && parsed !== null) {
      const value = parsed as Partial<Records>;
      return {
        date,
        dailyBest: value.date === date && Number.isInteger(value.dailyBest) ? value.dailyBest! : 0,
        allTimeBest: Number.isInteger(value.allTimeBest) ? value.allTimeBest! : 0,
      };
    }
  } catch {
    // Browser storage may be unavailable.
  }
  return emptyRecords();
}

export function TrainingStatsProvider({ children }: { children: ReactNode }) {
  const { userId, loading: authLoading } = useAuthState();
  const [currentStreak, setCurrentStreak] = useState(0);
  const [records, setRecords] = useState<Records>(emptyRecords);
  const [recordFlash, setRecordFlash] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const streakRef = useRef(0);
  const recordsRef = useRef(records);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoading(true);
      setError(false);
      if (!userId) {
        const guestRecords = readGuestRecords();
        recordsRef.current = guestRecords;
        setRecords(guestRecords);
        setLoading(false);
        return;
      }
      const initial = emptyRecords();
      recordsRef.current = initial;
      setRecords(initial);
      void (async () => {
        try {
          const response = await fetch("/api/phrase-mix?action=records", { cache: "no-store" });
          const result = await response.json().catch(() => null) as { records?: Records } | null;
          if (!response.ok || !result?.records) throw new Error("Record lookup failed");
          if (active) {
            const loaded = {
              date: result.records.date,
              dailyBest: Math.max(recordsRef.current.date === result.records.date ? recordsRef.current.dailyBest : 0, result.records.dailyBest),
              allTimeBest: Math.max(recordsRef.current.allTimeBest, result.records.allTimeBest),
            };
            recordsRef.current = loaded;
            setRecords(loaded);
          }
        } catch (reason) {
          if (active) {
            console.error("[training-stats] Could not load training records.", reason);
            setError(true);
          }
        } finally {
          if (active) setLoading(false);
        }
      })();
    });
    return () => { active = false; };
  }, [authLoading, userId]);

  const resetCurrentStreak = useCallback(() => {
    streakRef.current = 0;
    setCurrentStreak(0);
  }, []);

  const recordCorrectAnswer = useCallback(async () => {
    const nextStreak = streakRef.current + 1;
    streakRef.current = nextStreak;
    setCurrentStreak(nextStreak);

    const date = new Date().toISOString().slice(0, 10);
    const previous = recordsRef.current;
    const updated: Records = {
      date,
      dailyBest: Math.max(previous.date === date ? previous.dailyBest : 0, nextStreak),
      allTimeBest: Math.max(previous.allTimeBest, nextStreak),
    };
    const brokeRecord = updated.dailyBest > (previous.date === date ? previous.dailyBest : 0) || updated.allTimeBest > previous.allTimeBest;
    recordsRef.current = updated;
    setRecords(updated);
    if (brokeRecord) {
      setRecordFlash(true);
      window.setTimeout(() => setRecordFlash(false), 500);
    }

    if (!userId) {
      try {
        localStorage.setItem(GUEST_RECORDS_KEY, JSON.stringify(updated));
        setError(false);
        return true;
      } catch {
        setError(true);
        return false;
      }
    }

    try {
      const response = await fetch("/api/phrase-mix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ streak: nextStreak }),
      });
      const result = await response.json().catch(() => null) as { records?: Records } | null;
      if (!response.ok || !result?.records) throw new Error("Record save failed");
      const saved = result.records;
      const merged = {
        date: saved.date,
        dailyBest: Math.max(recordsRef.current.date === saved.date ? recordsRef.current.dailyBest : 0, saved.dailyBest),
        allTimeBest: Math.max(recordsRef.current.allTimeBest, saved.allTimeBest),
      };
      recordsRef.current = merged;
      setRecords(merged);
      setError(false);
      return true;
    } catch (reason) {
      console.error("[training-stats] Could not save training records.", reason);
      setError(true);
      return false;
    }
  }, [userId]);

  return (
    <TrainingStatsContext.Provider value={{
      currentStreak,
      dailyBest: records.date === new Date().toISOString().slice(0, 10) ? records.dailyBest : 0,
      allTimeBest: records.allTimeBest,
      recordFlash,
      loading,
      error,
      recordCorrectAnswer,
      resetCurrentStreak,
    }}>
      {children}
    </TrainingStatsContext.Provider>
  );
}

export function useTrainingStats() {
  const context = useContext(TrainingStatsContext);
  if (!context) throw new Error("useTrainingStats must be used within TrainingStatsProvider.");
  return context;
}
