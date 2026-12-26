"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useVideoVisibility } from "@/context/VideoVisibilityContext";

export const VIDEO_SUBS_CHANGE_EVENT = "lingomix:hardcoded-subs-change";

export function notifyHardcodedSubsChanged(videoId: string, hasHardcodedSubs: boolean) {
  window.dispatchEvent(new CustomEvent(VIDEO_SUBS_CHANGE_EVENT, { detail: { videoId, hasHardcodedSubs } }));
}

export default function HardcodedSubsToggle({ videoId, collectionId, itemId }: {
  videoId: string;
  collectionId?: string;
  itemId?: string;
}) {
  const { t } = useLanguage();
  const { setHideVideoOverride } = useVideoVisibility();
  const [hasHardcodedSubs, setHasHardcodedSubs] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<"load" | "save" | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ videoId });
    if (collectionId && itemId) {
      params.set("collectionId", collectionId);
      params.set("itemId", itemId);
    }
    void fetch(`/api/video-subtitles?${params.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        const result: unknown = await response.json().catch(() => null);
        if (!response.ok || typeof result !== "object" || result === null || !("hasHardcodedSubs" in result) || typeof result.hasHardcodedSubs !== "boolean" || !("canEdit" in result) || typeof result.canEdit !== "boolean") throw new Error("VIDEO_FLAG_LOAD_FAILED");
        if (active) setHasHardcodedSubs(result.hasHardcodedSubs);
        if (active) setCanEdit(result.canEdit);
      })
      .catch(() => { if (active) setError("load"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [collectionId, itemId, videoId]);

  async function update(value: boolean) {
    if (loading || saving || error || !canEdit) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/video-subtitles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId, collectionId, itemId, hasHardcodedSubs: value }),
      });
      if (!response.ok) throw new Error("VIDEO_FLAG_SAVE_FAILED");
      setHasHardcodedSubs(value);
      setHideVideoOverride(null);
      notifyHardcodedSubsChanged(videoId, value);
    } catch {
      setError("save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={hasHardcodedSubs}
          disabled={loading || saving || error !== null || !canEdit}
          onChange={(event) => void update(event.target.checked)}
          className="size-4 accent-primary"
          aria-label={t("player.videoHasHardcodedSubs")}
        />
        <span>{t("player.videoHasHardcodedSubs")}</span>
        {saving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
      </label>
      {error && <span role="alert" className="text-xs text-destructive">{error === "load" ? t("player.videoSubtitlesLoadError") : t("player.videoSubtitlesSaveError")}</span>}
    </div>
  );
}
