export const FAVORITES_CHANGED = "lingo-clips:favorites-changed";
export const FAVORITES_STORAGE_KEY = "lingo-clips:favorites-changed";

export function notifyFavoritesChanged() {
  window.dispatchEvent(new Event(FAVORITES_CHANGED));
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, `${Date.now()}-${Math.random()}`);
  } catch (error) {
    console.warn("[favorites] Could not notify other tabs.", {
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

export function isFavoritesStorageEvent(event: StorageEvent) {
  return event.key === FAVORITES_STORAGE_KEY || event.key === null;
}
