"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";

const STORAGE_KEY = "lingomix:video-hidden-override:v2";
type VideoVisibilityContextValue = {
  hideVideoOverride: boolean | null;
  setHideVideoOverride: (value: boolean | null) => void;
};

const VideoVisibilityContext = createContext<VideoVisibilityContextValue>({
  hideVideoOverride: null,
  setHideVideoOverride: () => undefined,
});

const CHANGE_EVENT = "lingomix:video-visibility-change";

function readPreference(): boolean | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "true" ? true : value === "false" ? false : null;
  } catch {
    return null;
  }
}

export function VideoVisibilityProvider({ children }: { children: ReactNode }) {
  const subscribe = useCallback((onStoreChange: () => void) => {
    window.addEventListener("storage", onStoreChange);
    window.addEventListener(CHANGE_EVENT, onStoreChange);
    return () => {
      window.removeEventListener("storage", onStoreChange);
      window.removeEventListener(CHANGE_EVENT, onStoreChange);
    };
  }, []);
  const hideVideoOverride = useSyncExternalStore(subscribe, readPreference, () => null);

  const setHideVideoOverride = useCallback((value: boolean | null) => {
    try {
      if (value === null) window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, String(value));
      window.dispatchEvent(new Event(CHANGE_EVENT));
    } catch (error) {
      console.error("[video-visibility] Could not save the video visibility preference.", {
        code: error instanceof Error ? error.message : "UNKNOWN_ERROR",
      });
    }
  }, []);

  const value = useMemo(() => ({ hideVideoOverride, setHideVideoOverride }), [hideVideoOverride, setHideVideoOverride]);
  return <VideoVisibilityContext.Provider value={value}>{children}</VideoVisibilityContext.Provider>;
}

export function useVideoVisibility() {
  return useContext(VideoVisibilityContext);
}
