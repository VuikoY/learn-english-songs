"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuthState } from "@/context/AuthContext";

type MistakeTrackingState = {
  mistakesEnabled: boolean | null;
  setMistakesEnabled: (enabled: boolean) => void;
};

const MistakeTrackingContext = createContext<MistakeTrackingState>({
  mistakesEnabled: null,
  setMistakesEnabled: () => {},
});

type LearningPlanResponse = {
  plan?: {
    config?: {
      mistakes_enabled?: boolean;
    };
  };
};

export function MistakeTrackingProvider({ children }: { children: ReactNode }) {
  const { userId, loading } = useAuthState();
  const [mistakesEnabled, setMistakesEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!userId) {
      queueMicrotask(() => setMistakesEnabled(false));
      return;
    }

    let active = true;
    void fetch("/api/learning-plan", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((value: LearningPlanResponse | null) => {
        if (active) setMistakesEnabled(value?.plan?.config?.mistakes_enabled !== false);
      })
      .catch(() => {
        if (active) setMistakesEnabled(false);
      });

    return () => {
      active = false;
    };
  }, [loading, userId]);

  return (
    <MistakeTrackingContext.Provider value={{ mistakesEnabled, setMistakesEnabled }}>
      {children}
    </MistakeTrackingContext.Provider>
  );
}

export function useMistakeTracking() {
  return useContext(MistakeTrackingContext);
}
