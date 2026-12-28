"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import InteractiveLyrics from "@/components/InteractiveLyrics";
import LearningModeControls from "@/components/LearningModeControls";
import GameMode from "@/components/game/GameMode";
import TrainingStatsBar from "@/components/game/TrainingStatsBar";
import SnippetPlayer, { type SnippetPlayerHandle } from "@/components/SnippetPlayer";
import { Headphones, LockKeyhole, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import { usePersistentState } from "@/lib/storage/usePersistentState";
import { AUDIO_END_BUFFER_SECONDS } from "@/lib/lyricTiming";
import { DIFFICULTIES, type Difficulty, type GameSettings } from "@/types/game";
import type { LyricLine } from "@/lib/types";
import type { TranscriptEditContext, TranscriptEditSave } from "@/components/TranscriptTimingEditor";
import { useAuthState } from "@/context/AuthContext";
import { isReportableYouTubeError } from "@/lib/reportBrokenVideo";

export type CollectionLearningItem = {
  id: string;
  youtubeId: string;
  songTitle: string;
  lineText: string;
  startTime: number;
  endTime: number;
  songId: string;
  authorId: string | null;
  sourceLineIndex: number | null;
  sourceLines: LyricLine[];
  hasHardcodedSubs?: boolean;
  collectionId?: string;
  collectionOwner?: boolean;
};

type Props = {
  items: CollectionLearningItem[];
  initialPosition?: number;
  onPositionChange?: (position: number, total: number) => void;
  onItemComplete?: (position: number, total: number) => void;
};
type View = "read" | "play";
type TrainingMode = "listening" | "active-recall";
type TimelineEntry = {
  line: LyricLine;
  item: CollectionLearningItem;
};

function createTimeline(items: CollectionLearningItem[]): TimelineEntry[] {
  let nextStart = 0;
  return items.map((item): TimelineEntry => {
    const duration = Math.max(0, item.endTime - item.startTime);
    const line: LyricLine = {
      text: item.lineText,
      start: nextStart,
      duration,
    };
    nextStart += duration + AUDIO_END_BUFFER_SECONDS;
    return { line, item };
  });
}

export default function CollectionLearningSession({ items, initialPosition = 0, onPositionChange, onItemComplete }: Props) {
  const { t } = useLanguage();
  const { userId } = useAuthState();
  const [sessionItems, setSessionItems] = useState(items);
  const [view, setView] = usePersistentState<View>(
    "lingo-clips:active-view",
    "read",
    (value): value is View => value === "read" || value === "play",
  );
  const [gameSettings, setGameSettings] = usePersistentState<GameSettings>(
    "lingo-clips:game-settings",
    { mode: "fill-blanks", difficulty: "easy" },
    (value): value is GameSettings =>
      typeof value === "object" && value !== null &&
      ["fill-blanks", "first-letter"].includes((value as GameSettings).mode) &&
      DIFFICULTIES.includes((value as GameSettings).difficulty),
  );
  const [position, setPosition] = useState(() => Math.min(Math.max(0, initialPosition), Math.max(0, items.length - 1)));
  const [trainingMode, setTrainingMode] = usePersistentState<TrainingMode>(
    "lingo-clips:collection-training-mode",
    "listening",
    (value): value is TrainingMode => value === "listening" || value === "active-recall",
  );
  const listeningGameModeRef = useRef<GameSettings["mode"]>(gameSettings.mode);
  const [rewardReadyLineIndex, setRewardReadyLineIndex] = useState<number | null>(null);
  const [rewardRevealedLineIndex, setRewardRevealedLineIndex] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [hasPlaybackStarted, setHasPlaybackStarted] = useState(false);
  const [clipEnded, setClipEnded] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const [unavailableNotice, setUnavailableNotice] = useState<"video" | "end" | "limit" | null>(null);
  const [autoPlay, setAutoPlay] = useState(false);
  const [gameProgress, setGameProgress] = useState({ current: 0, total: 0 });
  const [gameStartRequest, setGameStartRequest] = useState(0);
  const playerRef = useRef<SnippetPlayerHandle>(null);
  const consecutiveUnavailableRef = useRef(0);
  const unavailableVideoIdsRef = useRef(new Set<string>());

  useEffect(() => {
    if (view === "read") setView("play");
  }, [setView, view]);

  const timeline = useMemo(() => createTimeline(sessionItems), [sessionItems]);
  const lines = useMemo(() => timeline.map(({ line }) => line), [timeline]);
  const currentEntry = timeline[position] ?? timeline[0] ?? null;
  const playableLines = useMemo(
    () => lines.map((line, index) => ({ line, index })),
    [lines],
  );
  const readLinePosition = useMemo(() => {
    if (!hasPlaybackStarted) return 0;
    let linePosition = 0;
    for (const { line } of playableLines) {
      if (line.start > currentTime) break;
      linePosition += 1;
    }
    return linePosition;
  }, [currentTime, hasPlaybackStarted, playableLines]);
  const displayedProgress = view === "read" ? readLinePosition : gameProgress.current;

  const pausePlayer = useCallback(() => playerRef.current?.pause(), []);
  const playEditedLine = useCallback((seconds: number, _sourceLineIndex: number, duration: number) => {
    playerRef.current?.playRange(seconds, seconds + duration);
  }, []);
  const getLineEditContext = useCallback((lineIndex: number): TranscriptEditContext | undefined => {
    const item = timeline[lineIndex]?.item;
    if (!item) return undefined;
    if (item.sourceLineIndex === null) {
      if (!userId || !item.collectionOwner || !item.collectionId) return undefined;
      return {
        songId: item.songId,
        videoId: item.youtubeId,
        lineIndex: 0,
        line: {
          text: item.lineText,
          start: item.startTime,
          duration: item.endTime - item.startTime,
        },
        canEdit: true,
        collectionId: item.collectionId,
        collectionItemId: item.id,
      };
    }
    const sourceLine = item.sourceLines[item.sourceLineIndex];
    if (!sourceLine) {
      return {
        songId: item.songId,
        videoId: item.youtubeId,
        lineIndex: item.sourceLineIndex,
        line: {
          text: item.lineText,
          start: item.startTime,
          duration: item.endTime - item.startTime,
        },
        canEdit: Boolean(userId && item.collectionOwner),
        ...(item.collectionId ? { collectionId: item.collectionId, collectionItemId: item.id } : {}),
      };
    }
    return {
      songId: item.songId,
      videoId: item.youtubeId,
      lines: item.sourceLines,
      lineIndex: item.sourceLineIndex,
      line: sourceLine,
      previousLineIndex: item.sourceLineIndex > 0 ? item.sourceLineIndex - 1 : undefined,
      previousLine: item.sourceLines[item.sourceLineIndex - 1],
      nextLineIndex: item.sourceLineIndex + 1 < item.sourceLines.length ? item.sourceLineIndex + 1 : undefined,
      nextLine: item.sourceLines[item.sourceLineIndex + 1],
      canEdit: Boolean(userId && item.collectionOwner),
      ...(item.collectionId ? { collectionId: item.collectionId, collectionItemId: item.id } : {}),
    };
  }, [timeline, userId]);

  const saveCollectionLines = useCallback((save: TranscriptEditSave) => {
    if (save.collectionItemId) {
      const line = save.updates[0]?.line;
      if (!line) return;
      setSessionItems((current) => current.map((entry) => entry.id === save.collectionItemId ? {
        ...entry, lineText: line.text, startTime: line.start, endTime: line.start + line.duration,
      } : entry));
      return;
    }
    const { songId, updates } = save;
    const byIndex = new Map(updates.map(({ lineIndex, line }) => [lineIndex, line]));
    setSessionItems((current) => current.map((entry) => {
      if (entry.songId !== songId) return entry;
      let sourceLines = save.lines ?? entry.sourceLines.map((line, index) => byIndex.get(index) ?? line);
      const isEditedSourceLine = entry.sourceLineIndex === save.currentLineIndex;
      const oldSourceLine = entry.sourceLineIndex === null ? undefined : entry.sourceLines[entry.sourceLineIndex];
      let sourceLineIndex = isEditedSourceLine && save.editedLineIndex !== undefined ? save.editedLineIndex : entry.sourceLineIndex;
      if (save.lines && oldSourceLine && !isEditedSourceLine) {
        const matchingIndex = save.lines.findIndex((line) => line.start === oldSourceLine.start && line.text === oldSourceLine.text);
        if (matchingIndex >= 0) sourceLineIndex = matchingIndex;
      }
      if (save.deleteLineIndex !== undefined && sourceLineIndex !== null) {
        if (!save.lines) sourceLines = sourceLines.filter((_, index) => index !== save.deleteLineIndex);
        if (sourceLineIndex === save.deleteLineIndex) sourceLineIndex = null;
        else if (sourceLineIndex > save.deleteLineIndex) sourceLineIndex -= 1;
      }
      if (save.insert && sourceLineIndex !== null) {
        if (!save.lines) {
          sourceLines = [
            ...sourceLines.slice(0, save.insert.afterIndex + 1),
            save.insert.line,
            ...sourceLines.slice(save.insert.afterIndex + 1),
          ];
        }
        if (save.insert.afterIndex < sourceLineIndex) sourceLineIndex += 1;
      }
      if (sourceLineIndex === null) return { ...entry, sourceLines, sourceLineIndex };
      const updatedLine = sourceLines[sourceLineIndex];
      return updatedLine ? {
        ...entry,
        lineText: updatedLine.text,
        startTime: updatedLine.start,
        endTime: updatedLine.start + updatedLine.duration,
        sourceLines,
        sourceLineIndex,
      } : { ...entry, sourceLines };
    }));
  }, []);

  const playLine = useCallback((startSeconds: number, lineIndex?: number) => {
    const nextPosition = lineIndex ?? lines.findIndex((line) => line.start === startSeconds);
    if (nextPosition < 0 || nextPosition >= timeline.length) return;
    const line = timeline[nextPosition].line;
    setAutoPlay(true);
    setClipEnded(false);
    setPlayerError(false);
    setUnavailableNotice(null);
    setCurrentTime(line.start);
    if (nextPosition === position) {
      playerRef.current?.replay();
    } else {
      setPosition(nextPosition);
      onPositionChange?.(nextPosition, timeline.length);
    }
  }, [lines, onPositionChange, position, timeline]);

  const handleGameMode = useCallback((mode: GameSettings["mode"]) => {
    if (trainingMode === "active-recall") return;
    setGameSettings((previous) => ({ ...previous, mode }));
    setView("play");
    setGameStartRequest((request) => request + 1);
  }, [setGameSettings, setView, trainingMode]);

  const handleTrainingMode = useCallback((mode: TrainingMode) => {
    if (mode === trainingMode) return;
    setTrainingMode(mode);
    setRewardReadyLineIndex(null);
    setRewardRevealedLineIndex(null);
    if (mode === "active-recall") {
      listeningGameModeRef.current = gameSettings.mode;
      setGameSettings((previous) => ({ ...previous, mode: "fill-blanks" }));
      setView("play");
      setGameStartRequest((request) => request + 1);
      pausePlayer();
      return;
    }
    setGameSettings((previous) => ({ ...previous, mode: listeningGameModeRef.current }));
    if (currentEntry) playLine(currentEntry.line.start, position);
  }, [currentEntry, gameSettings.mode, pausePlayer, playLine, position, setGameSettings, setTrainingMode, setView, trainingMode]);

  const playActiveRecallReward = useCallback((lineIndex: number, nextLineIndex: number | null, onRewardFinished: () => void) => {
    const entry = timeline[lineIndex];
    if (!entry) {
      onRewardFinished();
      return;
    }
    setRewardRevealedLineIndex(lineIndex);
    playerRef.current?.playTimedRange(entry.item.startTime, entry.item.endTime, () => {
      setRewardReadyLineIndex(lineIndex);
      if (nextLineIndex !== null) {
        const next = timeline[nextLineIndex];
        setRewardReadyLineIndex(null);
        setRewardRevealedLineIndex(null);
        if (next) {
          setPosition(nextLineIndex);
          setCurrentTime(next.line.start);
        }
      }
      onRewardFinished();
    });
  }, [timeline]);

  const replayActiveRecallReward = useCallback((lineIndex: number) => {
    const entry = timeline[lineIndex];
    if (entry) playerRef.current?.playTimedRange(entry.item.startTime, entry.item.endTime);
  }, [timeline]);

  const handleTimeUpdate = useCallback((itemPosition: number, playerTime: number) => {
    const entry = timeline[itemPosition];
    if (!entry) return;
    setCurrentTime(entry.line.start + playerTime - entry.item.startTime);
  }, [timeline]);

  const handleClipEnded = useCallback((itemPosition: number) => {
    const entry = timeline[itemPosition];
    if (!entry) return;
    setClipEnded(true);
    setCurrentTime(entry.line.start + entry.line.duration + AUDIO_END_BUFFER_SECONDS);
    onItemComplete?.(itemPosition, timeline.length);
  }, [onItemComplete, timeline]);

  useEffect(() => {
    if (view !== "read" || !clipEnded || position >= timeline.length - 1) return;
    const timeoutId = window.setTimeout(
      () => playLine(timeline[position + 1].line.start, position + 1),
      700,
    );
    return () => window.clearTimeout(timeoutId);
  }, [clipEnded, playLine, position, timeline, view]);

  const onPlayingChange = useCallback((isPlaying: boolean) => {
    if (isPlaying) {
      consecutiveUnavailableRef.current = 0;
      setUnavailableNotice(null);
      setHasPlaybackStarted(true);
      setAutoPlay(true);
    }
  }, []);

  const handleSnippetPlayerError = useCallback((itemPosition: number, errorCode: number) => {
    if (!isReportableYouTubeError(errorCode)) return false;

    const videoId = timeline[itemPosition]?.item.youtubeId;
    if (!videoId) return false;
    unavailableVideoIdsRef.current.add(videoId);
    consecutiveUnavailableRef.current += 1;
    if (consecutiveUnavailableRef.current >= 3) {
      setUnavailableNotice("limit");
      return true;
    }

    const nextPosition = timeline.findIndex((entry, index) =>
      index > itemPosition && !unavailableVideoIdsRef.current.has(entry.item.youtubeId),
    );
    if (nextPosition >= 0) {
      playLine(timeline[nextPosition].line.start, nextPosition);
      if (trainingMode === "active-recall") {
        setGameStartRequest((request) => request + 1);
      }
      setUnavailableNotice("video");
    } else {
      setUnavailableNotice("end");
    }
    return true;
  }, [playLine, timeline, trainingMode]);

  const updateGameProgress = useCallback((current: number, total: number) => {
    setGameProgress((previous) =>
      previous.current === current && previous.total === total ? previous : { current, total },
    );
    if (total > 0 && current >= total) onItemComplete?.(position, timeline.length);
  }, [onItemComplete, position, timeline.length]);

  if (!currentEntry) return null;

  return (
    <div className="mx-auto mt-3 flex w-full flex-col gap-3">
      <div className="flex w-full max-w-full flex-col gap-2 overflow-x-hidden sm:flex-row sm:items-center sm:justify-between">
        <div className="grid w-full grid-cols-2 gap-1.5 rounded-lg border bg-muted/40 p-1 sm:w-auto" role="radiogroup" aria-label={t("collections.trainingMode")}>
          <Button type="button" size="sm" className="flex h-auto min-h-[36px] min-w-0 items-center justify-center gap-1 whitespace-normal px-2 py-1.5 text-center text-xs leading-tight sm:gap-2 sm:text-sm" variant={trainingMode === "listening" ? "default" : "outline"} role="radio" aria-checked={trainingMode === "listening"} onClick={() => handleTrainingMode("listening")}>
            <Headphones className="size-4 shrink-0" aria-hidden="true" />{t("collections.listeningMode")}
          </Button>
          <Button type="button" size="sm" className="flex h-auto min-h-[36px] min-w-0 items-center justify-center gap-1 whitespace-normal px-2 py-1.5 text-center text-xs leading-tight sm:gap-2 sm:text-sm" variant={trainingMode === "active-recall" ? "default" : "outline"} role="radio" aria-checked={trainingMode === "active-recall"} onClick={() => handleTrainingMode("active-recall")}>
            <Sparkles className="size-4 shrink-0" aria-hidden="true" />{t("collections.activeRecallMode")}
          </Button>
        </div>

        <LearningModeControls
          hideRead
          className="w-full min-w-0 sm:w-auto"
          view={view}
          gameMode={trainingMode === "active-recall" ? "fill-blanks" : gameSettings.mode}
          firstLetterDisabled={trainingMode === "active-recall"}
          onRead={() => {
            pausePlayer();
            setView("read");
          }}
          onGameMode={handleGameMode}
        />
      </div>

      <div className="flex flex-col gap-1">
        <p className="text-right text-xs text-muted-foreground" aria-live="polite">
          {t("game.line", { current: displayedProgress, total: gameProgress.total })}
        </p>
        <div className="relative">
          <SnippetPlayer
            ref={playerRef}
            key={currentEntry.item.id}
            itemId={currentEntry.item.id}
            videoId={currentEntry.item.youtubeId}
            startTime={currentEntry.item.startTime}
            endTime={currentEntry.item.endTime}
            hasHardcodedSubs={currentEntry.item.hasHardcodedSubs}
            autoPlay={trainingMode === "listening" && autoPlay}
            onTimeUpdate={(seconds) => handleTimeUpdate(position, seconds)}
            onPlayingChange={onPlayingChange}
            onEnded={() => handleClipEnded(position)}
            onError={() => setPlayerError(true)}
            onPlayerError={(errorCode) => handleSnippetPlayerError(position, errorCode)}
          />
          {unavailableNotice && unavailableNotice !== "video" && (
            <div role="status" className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-black/90 px-6 text-center text-sm text-white">
              {unavailableNotice === "limit" ? t("game.skipLimit") : t("collections.videoUnavailable")}
            </div>
          )}
          {trainingMode === "active-recall" && (
            <div className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-xl bg-zinc-950/75 px-6 text-center text-white backdrop-blur-sm transition-opacity duration-500 ${rewardRevealedLineIndex === position ? "pointer-events-none opacity-0" : "opacity-100"}`} role="status" aria-hidden={rewardRevealedLineIndex === position}>
              <LockKeyhole className="size-9 text-primary" aria-hidden="true" />
              <p className="max-w-md text-lg font-semibold sm:text-xl">{t("collections.activeRecallOverlay")}</p>
            </div>
          )}
        </div>
      </div>
      <TrainingStatsBar />
      {playerError && <p role="alert" className="text-sm text-destructive">{t("collections.playerError")}</p>}
      {unavailableNotice && (
        <p role="status" className="text-sm text-muted-foreground">
          {unavailableNotice === "limit"
            ? t("game.skipLimit")
            : unavailableNotice === "end"
              ? t("collections.videoUnavailable")
              : t("game.videoUnavailable")}
        </p>
      )}

      <div className={view === "read" ? "w-full" : "hidden"}>
        <InteractiveLyrics
          lines={lines}
          currentTime={currentTime}
          getLineYoutubeId={(lineIndex) => timeline[lineIndex]?.item.youtubeId}
          getLineEditContext={getLineEditContext}
          onPause={pausePlayer}
          onLineSaved={saveCollectionLines}
          onEditPlayLine={playEditedLine}
          onSeek={(seconds) => {
            const lineIndex = lines.findIndex((line) => line.start === seconds);
            playLine(seconds, lineIndex);
          }}
        />
      </div>
      <div className={view === "play" ? "" : "hidden"}>
        <GameMode
          active={view === "play"}
          hasPlaybackStarted={hasPlaybackStarted}
          startRequest={gameStartRequest}
          lines={lines}
          collectionId={currentEntry.item.collectionId}
          activeRecall={trainingMode === "active-recall"}
          activeRecallRewardReady={rewardReadyLineIndex === position}
          onActiveRecallComplete={playActiveRecallReward}
          onPlayActiveRecallReward={replayActiveRecallReward}
          currentTime={currentTime}
          getLineYoutubeId={(lineIndex) => timeline[lineIndex]?.item.youtubeId}
          getLineEditContext={getLineEditContext}
          onLineSaved={saveCollectionLines}
          onEditPlayLine={playEditedLine}
          settings={gameSettings}
          learningActivitySource="collection"
          onDifficultyChange={(difficulty: Difficulty) =>
            setGameSettings((previous) => ({ ...previous, difficulty }))
          }
          onProgressChange={updateGameProgress}
          onPlayLine={playLine}
          onAutoAdvance={(lineIndex, startSeconds) => playLine(startSeconds, lineIndex)}
          onPauseAtBoundary={pausePlayer}
          onPause={pausePlayer}
        />
      </div>
    </div>
  );
}
