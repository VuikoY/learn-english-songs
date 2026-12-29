// components/YouTubePlayer.tsx
"use client"; // react-youtube uses a browser iframe, so this must be a client component.

import {
  useCallback,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import YouTube, { type YouTubeEvent, type YouTubePlayer as YTPlayer } from "react-youtube";
import { AUDIO_END_BUFFER_SECONDS, AUDIO_START_BUFFER_SECONDS } from "@/lib/lyricTiming";
import { isReportableYouTubeError, reportBrokenVideo } from "@/lib/reportBrokenVideo";
import { useLanguage } from "@/context/LanguageContext";

/**
 * Methods exposed to the parent component through a ref:
 *   playerRef.current?.pause()
 */
export type PlayerHandle = {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  playRange: (startSeconds: number, endSeconds: number) => void;
  playTimedRange: (startSeconds: number, endSeconds: number, onFinished?: () => void) => void;
  getVolume: () => number;
  setVolume: (volume: number) => void;
};

type Props = {
  videoId: string;
  autoPlay?: boolean;
  onReady?: () => void;
  /** Return true when the parent handles the error. */
  onPlayerError?: (errorCode: number) => boolean;
  /** Called about four times per second while the video is playing. */
  onTimeUpdate?: (seconds: number) => void;
  /** Called when playback starts (true) or pauses (false). */
  onPlayingChange?: (isPlaying: boolean) => void;
  snippetRange?: { start: number; end: number };
  snippetHotkey?: boolean;
};

// Player state codes from the YouTube IFrame API.
const STATE_PLAYING = 1;
const STATE_ENDED = 0;

// Poll the current time every 250 ms, which is sufficient for subtitle updates.
const POLL_INTERVAL_MS = 250;

function hasAttachedPlayerFrame(player: YTPlayer): boolean {
  try {
    const iframe = player.getIframe();
    return Boolean(iframe?.isConnected && iframe.src);
  } catch {
    return false;
  }
}

function isMissingPlayerFrameError(error: unknown): boolean {
  return error instanceof TypeError && /reading .?src|(?:null|undefined).*src/iu.test(error.message);
}

function readPlayerValue<T>(player: YTPlayer, read: () => T, fallback: T): T {
  try {
    if (!hasAttachedPlayerFrame(player)) return fallback;
    return read();
  } catch (error) {
    if (!isMissingPlayerFrameError(error)) throw error;
    console.warn("[YouTubePlayer] The embedded player frame disappeared while reading player state.");
    return fallback;
  }
}

const YouTubePlayer = forwardRef<PlayerHandle, Props>(function YouTubePlayer(
  { videoId, autoPlay = false, onReady, onPlayerError, onTimeUpdate, onPlayingChange, snippetRange, snippetHotkey = true },
  ref,
) {
  const { t } = useLanguage();
  // Store the YouTube player instance when it becomes ready.
  const playerRef = useRef<YTPlayer | null>(null);
  const rangeEndRef = useRef<number | null>(null);
  const rangeFinishedRef = useRef<(() => void) | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playerError, setPlayerError] = useState<number | null>(null);

  const runPlayerCommand = useCallback((player: YTPlayer, command: () => void, attempt = 0): boolean => {
    try {
      command();
      return true;
    } catch (error) {
      if (!isMissingPlayerFrameError(error)) throw error;
      if (attempt < 3 && typeof window !== "undefined") {
        window.setTimeout(() => {
          if (playerRef.current === player) runPlayerCommand(player, command, attempt + 1);
        }, 120);
        return true;
      }
      console.warn("[YouTubePlayer] The embedded player frame disappeared before a command completed.");
      return false;
    }
  }, []);

  const replaySnippet = useCallback(() => {
    if (!snippetRange) return;
    if (isPlaying) {
      const player = playerRef.current;
      if (player) runPlayerCommand(player, () => { void player.pauseVideo(); });
      return;
    }
    const player = playerRef.current;
    if (player) {
      const started = runPlayerCommand(player, () => {
        void player.seekTo(Math.max(0, snippetRange.start - AUDIO_START_BUFFER_SECONDS), true);
        void player.playVideo();
      });
      rangeEndRef.current = started ? snippetRange.end + AUDIO_END_BUFFER_SECONDS : null;
    }
  }, [isPlaying, runPlayerCommand, snippetRange]);

  useEffect(() => {
    if (!snippetRange || !snippetHotkey) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (event.key !== "1" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      replaySnippet();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [replaySnippet, snippetHotkey, snippetRange]);

  // Expose play, pause, seekTo, and volume controls to the parent component.
  useImperativeHandle(
    ref,
    () => ({
      play: () => {
        rangeEndRef.current = null;
        rangeFinishedRef.current = null;
        const player = playerRef.current;
        if (player) runPlayerCommand(player, () => { void player.playVideo(); });
      },
      pause: () => {
        rangeEndRef.current = null;
        rangeFinishedRef.current = null;
        const player = playerRef.current;
        if (player) runPlayerCommand(player, () => { void player.pauseVideo(); });
      },
      seekTo: (seconds: number) => {
        rangeEndRef.current = null;
        rangeFinishedRef.current = null;
        const player = playerRef.current;
        if (player && runPlayerCommand(player, () => { void player.seekTo(seconds, true); })) {
          onTimeUpdate?.(seconds); // Update the UI immediately rather than waiting for the next poll.
        }
      },
      playRange: (startSeconds: number, endSeconds: number) => {
        const player = playerRef.current;
        if (!player || !Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) return;
        const started = runPlayerCommand(player, () => {
          void player.seekTo(Math.max(0, startSeconds - AUDIO_START_BUFFER_SECONDS), true);
          void player.playVideo();
        });
        rangeEndRef.current = started ? endSeconds + AUDIO_END_BUFFER_SECONDS : null;
        rangeFinishedRef.current = null;
      },
      playTimedRange: (startSeconds: number, endSeconds: number, onFinished) => {
        const player = playerRef.current;
        if (!player || !Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) return;
        const started = runPlayerCommand(player, () => {
          void player.seekTo(startSeconds, true);
          void player.playVideo();
        });
        rangeEndRef.current = started ? endSeconds : null;
        rangeFinishedRef.current = started ? onFinished ?? null : null;
      },
      getVolume: () => {
        const player = playerRef.current;
        return player ? readPlayerValue(player, () => player.getVolume(), 100) : 100;
      },
      setVolume: (volume: number) => {
        const player = playerRef.current;
        if (player) runPlayerCommand(player, () => { void player.setVolume(volume); });
      },
    }),
    [onTimeUpdate, runPlayerCommand],
  );

  // The YouTube IFrame API has no time-changed event, so poll getCurrentTime while playing.
  useEffect(() => {
    if (!isPlaying) return;
    const intervalId = setInterval(() => {
      const player = playerRef.current;
      if (!player || !hasAttachedPlayerFrame(player)) return;
      // The YouTube IFrame API returns getCurrentTime synchronously. Avoid
      // yielding between reading the clock and checking the line boundary.
      const time = readPlayerValue(player, () => player.getCurrentTime(), Number.NaN);
      if (!Number.isFinite(time)) return;
      const rangeEnd = rangeEndRef.current;
      if (rangeEnd !== null && time >= rangeEnd) {
        rangeEndRef.current = null;
        const onFinished = rangeFinishedRef.current;
        rangeFinishedRef.current = null;
        runPlayerCommand(player, () => {
          void player.pauseVideo();
          void player.seekTo(rangeEnd, true);
        });
        onTimeUpdate?.(rangeEnd);
        onFinished?.();
        return;
      }
      onTimeUpdate?.(time);
    }, POLL_INTERVAL_MS);

    // Stop polling when playback pauses or the component unmounts.
    return () => clearInterval(intervalId);
  }, [isPlaying, onTimeUpdate, runPlayerCommand]);

  // Save the player instance after it loads.
  const handleReady = (event: YouTubeEvent) => {
    playerRef.current = event.target;
    setPlayerError(null);
    onReady?.();
    if (autoPlay) {
      runPlayerCommand(event.target, () => {
        void event.target.playVideo();
      });
    }
  };

  const handleError = (event: YouTubeEvent<number>) => {
    console.error("[YouTubePlayer] YouTube player error", { videoId, code: event.data });
    if (isReportableYouTubeError(event.data)) reportBrokenVideo(videoId, event.data);
    if (onPlayerError?.(event.data)) {
      setPlayerError(null);
      return;
    }
    if (isReportableYouTubeError(event.data)) {
      setPlayerError(event.data);
      return;
    }
    setPlayerError(event.data);
  };

  // Handle player state changes such as play, pause, buffering, and end.
  const handleStateChange = async (event: YouTubeEvent<number>) => {
    const playing = event.data === STATE_PLAYING;
    setIsPlaying(playing);
    if (playing) {
      setPlayerError(null);
    }
    onPlayingChange?.(playing);

    if (event.data === STATE_ENDED && rangeEndRef.current !== null) {
      const endTime = rangeEndRef.current;
      const onFinished = rangeFinishedRef.current;
      rangeEndRef.current = null;
      rangeFinishedRef.current = null;
      const player = playerRef.current;
      if (player) runPlayerCommand(player, () => { void player.seekTo(endTime, true); });
      onTimeUpdate?.(endTime);
      onFinished?.();
    }

    // On pause or seek, sync the current time once so the highlighted lyric matches the timeline.
    if (!playing && playerRef.current) {
      const player = playerRef.current;
      const time = readPlayerValue(player, () => player.getCurrentTime(), Number.NaN);
      if (Number.isFinite(time)) onTimeUpdate?.(time);
    }
  };

  return (
    <div className="w-full">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
        <YouTube
          videoId={videoId}
          className="h-full w-full"
          iframeClassName="h-full w-full"
          opts={{
            width: "100%",
            height: "100%",
            playerVars: {
              autoplay: autoPlay ? 1 : 0,
              cc_load_policy: 0,
              iv_load_policy: 3,
              rel: 0, // Do not show related videos from other channels.
              playsinline: 1, // Keep playback inline on iOS.
              origin: typeof window !== "undefined" ? window.location.origin : undefined,
            },
          }}
          onReady={handleReady}
          onStateChange={handleStateChange}
          onError={handleError}
        />
      </div>
      {playerError !== null && (
        isReportableYouTubeError(playerError)
          ? <p role="status" className="mt-2 text-sm text-destructive">{t("game.videoUnavailablePlayer")}</p>
          : <p role="alert" className="mt-2 text-sm text-destructive">
            {`YouTube could not play this video (error ${playerError}). Please try another video.`}
          </p>
      )}
    </div>
  );
});

export default YouTubePlayer;
