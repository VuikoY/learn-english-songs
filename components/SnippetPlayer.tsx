"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import YouTube, { type YouTubeEvent, type YouTubeProps, type YouTubePlayer as YTPlayer } from "react-youtube";
import { AUDIO_END_BUFFER_SECONDS, AUDIO_START_BUFFER_SECONDS } from "@/lib/lyricTiming";
import { isReportableYouTubeError, reportBrokenVideo } from "@/lib/reportBrokenVideo";
import { useLanguage } from "@/context/LanguageContext";
import { useVideoVisibility } from "@/context/VideoVisibilityContext";
import SnippetOverlay from "@/components/SnippetOverlay";
import { VIDEO_SUBS_CHANGE_EVENT } from "@/components/HardcodedSubsToggle";

export type SnippetPlayerHandle = {
  replay: () => void;
  pause: () => void;
  restart: () => void;
  playRange: (startTime: number, endTime: number) => void;
  playTimedRange: (startTime: number, endTime: number, onFinished?: () => void) => void;
};

type Props = {
  itemId: string;
  videoId: string;
  startTime: number;
  endTime: number;
  autoPlay?: boolean;
  onTimeUpdate: (seconds: number) => void;
  onPlayingChange: (isPlaying: boolean) => void;
  onEnded: () => void;
  onError: () => void;
  onPlayerError?: (errorCode: number) => boolean;
  hasHardcodedSubs?: boolean;
};

const STATE_ENDED = 0;
const STATE_PLAYING = 1;
const POLL_INTERVAL_MS = 100;

const SnippetPlayer = forwardRef<SnippetPlayerHandle, Props>(function SnippetPlayer(
  { itemId, videoId, startTime, endTime, autoPlay = true, onTimeUpdate, onPlayingChange, onEnded, onError, onPlayerError, hasHardcodedSubs = false },
  ref,
) {
  const { t } = useLanguage();
  const { hideVideoOverride } = useVideoVisibility();
  const [resolvedHasHardcodedSubs, setResolvedHasHardcodedSubs] = useState(hasHardcodedSubs);
  const effectiveHideVideo = hideVideoOverride ?? resolvedHasHardcodedSubs;
  const bufferedStartTime = Math.max(0, startTime - AUDIO_START_BUFFER_SECONDS);
  const bufferedEndTime = endTime + AUDIO_END_BUFFER_SECONDS;
  const playerRef = useRef<YTPlayer | null>(null);
  const endedRef = useRef(false);
  const loadedItemIdRef = useRef<string | null>(null);
  const onEndedRef = useRef(onEnded);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onErrorRef = useRef(onError);
  const onPlayerErrorRef = useRef(onPlayerError);
  const previewEndTimeRef = useRef<number | null>(null);
  const previewingLineRef = useRef(false);
  const rangeFinishedRef = useRef<(() => void) | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [unavailableError, setUnavailableError] = useState(false);
  useEffect(() => setResolvedHasHardcodedSubs(hasHardcodedSubs), [hasHardcodedSubs]);
  useEffect(() => {
    function onFlagChange(event: Event) {
      const detail = (event as CustomEvent<{ videoId?: unknown; hasHardcodedSubs?: unknown }>).detail;
      if (detail?.videoId === videoId && typeof detail.hasHardcodedSubs === "boolean") setResolvedHasHardcodedSubs(detail.hasHardcodedSubs);
    }
    window.addEventListener(VIDEO_SUBS_CHANGE_EVENT, onFlagChange);
    return () => window.removeEventListener(VIDEO_SUBS_CHANGE_EVENT, onFlagChange);
  }, [videoId]);
  onEndedRef.current = onEnded;
  onTimeUpdateRef.current = onTimeUpdate;
  onErrorRef.current = onError;
  onPlayerErrorRef.current = onPlayerError;

  const finishSnippet = useCallback(() => {
    if (endedRef.current) return;
    const previewingLine = previewingLineRef.current;
    const endTime = previewEndTimeRef.current ?? bufferedEndTime;
    endedRef.current = true;
    setHasEnded(true);
    playerRef.current?.pauseVideo();
    playerRef.current?.seekTo(endTime, true);
    setIsPlaying(false);
    previewEndTimeRef.current = null;
    previewingLineRef.current = false;
    if (!previewingLine) {
      onTimeUpdateRef.current(bufferedEndTime);
      onEndedRef.current();
    } else {
      const onFinished = rangeFinishedRef.current;
      rangeFinishedRef.current = null;
      onFinished?.();
    }
  }, [bufferedEndTime]);

  const loadSnippet = useCallback((player: YTPlayer) => {
    endedRef.current = false;
    setUnavailableError(false);
    previewEndTimeRef.current = null;
    previewingLineRef.current = false;
    rangeFinishedRef.current = null;
    loadedItemIdRef.current = itemId;
    onTimeUpdateRef.current(bufferedStartTime);
    setIsPlaying(false);
    const options = { videoId, startSeconds: bufferedStartTime, endSeconds: bufferedEndTime };
    if (autoPlay) player.loadVideoById(options);
    else player.cueVideoById(options);
  }, [autoPlay, bufferedEndTime, bufferedStartTime, itemId, videoId]);

  useImperativeHandle(ref, () => ({
    replay: () => {
      const player = playerRef.current;
      if (!player) return;
      endedRef.current = false;
      setHasEnded(false);
      previewEndTimeRef.current = null;
      previewingLineRef.current = false;
      rangeFinishedRef.current = null;
      player.seekTo(bufferedStartTime, true);
      player.playVideo();
    },
    pause: () => playerRef.current?.pauseVideo(),
    restart: () => {
      const player = playerRef.current;
      if (!player) return;
      endedRef.current = false;
      setHasEnded(false);
      previewEndTimeRef.current = null;
      previewingLineRef.current = false;
      rangeFinishedRef.current = null;
      player.seekTo(bufferedStartTime, true);
      player.pauseVideo();
      onTimeUpdateRef.current(bufferedStartTime);
    },
    playRange: (startTime, endTime) => {
      const player = playerRef.current;
      if (!player || !Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) return;
      endedRef.current = false;
      previewingLineRef.current = true;
      previewEndTimeRef.current = endTime + AUDIO_END_BUFFER_SECONDS;
      rangeFinishedRef.current = null;
      player.seekTo(Math.max(0, startTime - AUDIO_START_BUFFER_SECONDS), true);
      player.playVideo();
    },
    playTimedRange: (startTime, endTime, onFinished) => {
      const player = playerRef.current;
      if (!player || !Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) return;
      endedRef.current = false;
      previewingLineRef.current = true;
      previewEndTimeRef.current = endTime;
      rangeFinishedRef.current = onFinished ?? null;
      player.seekTo(startTime, true);
      player.playVideo();
    },
  }), [bufferedStartTime]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || loadedItemIdRef.current === itemId) return;
    loadSnippet(player);
  }, [itemId, loadSnippet]);

  useEffect(() => {
    if (!isPlaying) return;
    let polling = false;
    const timerId = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || endedRef.current || polling) return;
      polling = true;
      try {
        const currentTime = player.getCurrentTime();
        if (!previewingLineRef.current) onTimeUpdateRef.current(currentTime);
        if (currentTime >= (previewEndTimeRef.current ?? bufferedEndTime)) finishSnippet();
      } catch {
        onErrorRef.current();
      } finally {
        polling = false;
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timerId);
  }, [bufferedEndTime, finishSnippet, isPlaying]);

  const activateOverlay = useCallback((hideVideo = resolvedHasHardcodedSubs) => {
    if (isPlaying && !hideVideo) {
      playerRef.current?.pauseVideo();
      return;
    }
    endedRef.current = false;
    setHasEnded(false);
    previewingLineRef.current = false;
    previewEndTimeRef.current = bufferedEndTime;
    playerRef.current?.seekTo(bufferedStartTime, true);
    playerRef.current?.playVideo();
  }, [bufferedEndTime, bufferedStartTime, isPlaying, resolvedHasHardcodedSubs]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (event.key !== "1" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      activateOverlay(effectiveHideVideo);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activateOverlay, effectiveHideVideo]);

  function handleReady(event: YouTubeEvent) {
    playerRef.current = event.target;
    loadSnippet(event.target);
  }

  function handlePlayerError(event: YouTubeEvent<number>) {
    console.error("[SnippetPlayer] YouTube player error", { videoId, code: event.data });
    reportBrokenVideo(videoId, event.data);
    if (isReportableYouTubeError(event.data)) setUnavailableError(true);
    if (onPlayerErrorRef.current?.(event.data)) return;
    onErrorRef.current();
  }

  function handleStateChange(event: YouTubeEvent<number>) {
    setIsPlaying(event.data === STATE_PLAYING);
    if (event.data === STATE_PLAYING) setUnavailableError(false);
    if (event.data === STATE_PLAYING) setHasEnded(false);
    onPlayingChange(event.data === STATE_PLAYING);
    if (event.data === STATE_ENDED) finishSnippet();
  }

  const opts: YouTubeProps["opts"] = {
    width: "100%",
    height: "100%",
    playerVars: {
      autoplay: 0,
      controls: 1,
      disablekb: 1,
      playsinline: 1,
      rel: 0,
      origin: typeof window !== "undefined" ? window.location.origin : undefined,
    },
  };

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
      <YouTube
        className="h-full w-full"
        iframeClassName="h-full w-full"
        opts={opts}
        onReady={handleReady}
        onStateChange={handleStateChange}
        onError={handlePlayerError}
      />
      {unavailableError && (
        <div role="status" className="absolute inset-0 flex items-center justify-center bg-black/90 px-6 text-center text-sm text-white">
          {t("game.videoUnavailablePlayer")}
        </div>
      )}
      {!unavailableError && <SnippetOverlay isPlaying={isPlaying} hasPlayed={hasEnded} hasHardcodedSubs={resolvedHasHardcodedSubs} onActivate={activateOverlay} />}
    </div>
  );
});

export default SnippetPlayer;
