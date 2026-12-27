"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Play, RotateCcw, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import YouTubePlayer from "@/components/YouTubePlayer";
import { useLanguage } from "@/context/LanguageContext";

type Item = { id: string; collection_id: string; collection_title: string; language: string; video_id: string; line_text: string; broken_at: string | null; player_video_id: string | null };
type Video = { id: string; youtube_id: string; title: string; broken_at: string | null; error_count: number; last_error_code: number | null; last_error_at: string | null; items: Item[] };
type Payload = { videos: Video[]; orphans: Item[] };

export default function ProblemVideosManager() {
  const { t, uiLanguage } = useLanguage();
  const [data, setData] = useState<Payload>({ videos: [], orphans: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"load" | "action" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/problem-videos", { cache: "no-store" });
      const result = await response.json() as Payload;
      if (!response.ok || !Array.isArray(result.videos) || !Array.isArray(result.orphans)) throw new Error("LOAD_FAILED");
      setData(result);
    } catch (loadError) {
      console.error("[problem-videos] Could not load problem videos", loadError);
      setError("load");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function mutate(method: "PATCH" | "DELETE", payload: Record<string, string>, confirmText?: string) {
    const key = payload.videoId ?? payload.itemId ?? payload.action ?? payload.scope ?? "all";
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(key);
    setError(null);
    try {
      const response = await fetch("/api/admin/problem-videos", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("ACTION_FAILED");
      await load();
    } catch (actionError) {
      console.error("[problem-videos] Action failed", actionError);
      setError("action");
    } finally { setBusy(null); }
  }

  function itemRow(item: Item) {
    return <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 border-t py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{item.collection_title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{item.line_text}</p>
      </div>
      <div className="flex shrink-0 gap-1">
        {item.player_video_id && <Button type="button" variant={playingVideoId === item.player_video_id ? "outline" : "default"} size="sm" className="size-8 px-0" aria-label={playingVideoId === item.player_video_id ? t("admin.closePlayer") : t("admin.play")} title={playingVideoId === item.player_video_id ? t("admin.closePlayer") : t("admin.play")} aria-pressed={playingVideoId === item.player_video_id} onClick={() => setPlayingVideoId((current) => current === item.player_video_id ? null : item.player_video_id)}>
          {playingVideoId === item.player_video_id ? <Square className="size-3" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
        </Button>}
        {item.broken_at && <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void mutate("PATCH", { action: "restore-item", videoId: item.video_id, language: item.language })}>
          <RotateCcw className="size-3.5" aria-hidden="true" />{t("admin.restoreItem")}
        </Button>}
        <Button type="button" variant="ghost" size="sm" className="size-8 px-0 text-destructive" aria-label={t("admin.delete")} disabled={busy !== null} onClick={() => void mutate("DELETE", { scope: "item", itemId: item.id, collectionId: item.collection_id }, t("admin.deleteItemConfirm"))}>
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
      {item.player_video_id && playingVideoId === item.player_video_id && <div className="basis-full"><YouTubePlayer videoId={item.player_video_id} autoPlay /></div>}
    </li>;
  }

  const formatDate = (date: string | null) => date ? new Intl.DateTimeFormat(uiLanguage, { dateStyle: "medium", timeStyle: "short" }).format(new Date(date)) : "\u2014";
  const hasEntries = data.videos.length > 0 || data.orphans.length > 0;

  return <main className="mx-auto w-full max-w-5xl space-y-4 px-3 py-5 sm:px-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-bold sm:text-2xl">{t("admin.problemVideos")}</h1><p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("admin.problemVideosSubtitle")}</p></div>
      <Button type="button" variant="outline" disabled={busy !== null || loading || !hasEntries} onClick={() => void mutate("PATCH", { action: "restore-all" })}><RotateCcw className="size-4" aria-hidden="true" />{t("admin.restoreAll")}</Button>
    </div>
    {error && <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{error === "load" ? t("admin.loadError") : t("admin.actionError")}</p>}
    {loading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{t("courses.loading")}</p> : !hasEntries ? <p className="rounded-xl border p-5 text-sm text-muted-foreground">{t("admin.empty")}</p> : <>
      {data.videos.length > 0 && <section className="space-y-3" aria-label={t("admin.videoGroup")}>
        {data.videos.map((video) => <article key={video.id} className="rounded-xl border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">{video.title || video.youtube_id}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{t("admin.youtubeId", { id: video.youtube_id })}{" \u00b7 "}{t("admin.errorCount", { count: video.error_count })}{" \u00b7 "}{t("admin.lastErrorCode", { code: video.last_error_code ?? "—" })}{" \u00b7 "}{t("admin.lastErrorAt", { date: formatDate(video.last_error_at) })}{video.broken_at ? ` · ${t("admin.brokenAt", { date: formatDate(video.broken_at) })}` : ""}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("admin.fragments", { count: video.items.length })}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant={playingVideoId === video.youtube_id ? "outline" : "default"} size="sm" className="size-9 px-0" aria-label={playingVideoId === video.youtube_id ? t("admin.closePlayer") : t("admin.play")} title={playingVideoId === video.youtube_id ? t("admin.closePlayer") : t("admin.play")} aria-pressed={playingVideoId === video.youtube_id} onClick={() => setPlayingVideoId((current) => current === video.youtube_id ? null : video.youtube_id)}>
                {playingVideoId === video.youtube_id ? <Square className="size-3.5" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void mutate("PATCH", { action: "restore-video", videoId: video.youtube_id })}><RotateCcw className="size-3.5" aria-hidden="true" />{t("admin.restoreVideo")}</Button>
              <Button type="button" variant="outline" size="sm" className="text-destructive" disabled={busy !== null} onClick={() => void mutate("DELETE", { scope: "video", videoId: video.youtube_id }, t("admin.deleteVideoConfirm"))}><Trash2 className="size-3.5" aria-hidden="true" />{t("admin.delete")}</Button>
              {video.items.length > 0 && <Button type="button" variant="ghost" size="sm" aria-expanded={expanded === video.id} onClick={() => setExpanded((current) => current === video.id ? null : video.id)}>{expanded === video.id ? t("admin.hideFragments") : t("admin.showFragments")}</Button>}
            </div>
          </div>
          {playingVideoId === video.youtube_id && <div className="mt-4"><YouTubePlayer videoId={video.youtube_id} autoPlay /></div>}
          {expanded === video.id && <ul className="mt-3">{video.items.map(itemRow)}</ul>}
        </article>)}
      </section>}
      {data.orphans.length > 0 && <section className="space-y-3" aria-label={t("admin.orphanGroup")}><h2 className="text-lg font-semibold">{t("admin.orphanGroup")}</h2>
        {data.orphans.map((item) => <article key={item.id} className="rounded-xl border px-4"><ul>{itemRow(item)}</ul></article>)}
      </section>}
    </>}
  </main>;
}
