"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import YouTubePlayer, { type PlayerHandle } from "@/components/YouTubePlayer";
import InteractiveLyrics from "@/components/InteractiveLyrics";
import GameMode from "@/components/game/GameMode";
import TrainingStatsBar from "@/components/game/TrainingStatsBar";
import LearningModeControls from "@/components/LearningModeControls";
import { useLanguage } from "@/context/LanguageContext";
import { DEMO_VIDEO_ID } from "@/lib/mock-lyrics";
import type { LyricLine } from "@/lib/types";
import { usePersistentState } from "@/lib/storage/usePersistentState";
import { DIFFICULTIES, type GameSettings } from "@/types/game";
import { useAuthState } from "@/context/AuthContext";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { AUDIO_START_BUFFER_SECONDS } from "@/lib/lyricTiming";
import type { TranscriptEditSave } from "@/components/TranscriptTimingEditor";
import LearningPageSidebar from "@/components/LearningPageSidebar";
import DailyPlanLauncher from "@/components/DailyPlanLauncher";

type View = "read" | "play";

export default function HomePage() {
  return (
    <Suspense fallback={<main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4" aria-busy="true" />}>
      <SongPageContent />
    </Suspense>
  );
}

function SongPageContent() {
  const params = useParams<{ youtube_id: string }>();
  const searchParams = useSearchParams();
  const routeVideoId = params.youtube_id;
  const lyricsTitle = searchParams.get("title")?.trim() ?? "";
  const lyricsArtist = searchParams.get("artist")?.trim() ?? "";
  const { userId, loading: authLoading } = useAuthState();
  const { t, sourceLanguage } = useLanguage();
  const videoId = routeVideoId || DEMO_VIDEO_ID;
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [hasPlaybackStarted, setHasPlaybackStarted] = useState(false);
  const [gameProgress, setGameProgress] = useState({ current: 0, total: 0 });
  const [gameStartRequest, setGameStartRequest] = useState(0);
  const [songDbId, setSongDbId] = useState<string | null>(null);
  const [songOwnerId, setSongOwnerId] = useState<string | null>(null);
  const [hasHardcodedSubs, setHasHardcodedSubs] = useState(false);
  const [mediaTitle, setMediaTitle] = useState(lyricsTitle);
  const [videoUnavailable, setVideoUnavailable] = useState(false);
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
  const playableLines = useMemo(
    () => lines.map((line, index) => ({ line, index })),
    [lines],
  );
  const readLinePosition = useMemo(() => {
    if (!hasPlaybackStarted) return 0;
    let position = 0;
    for (let index = 0; index < playableLines.length; index += 1) {
      if (playableLines[index].line.start > currentTime) break;
      position = index + 1;
    }
    return position;
  }, [currentTime, hasPlaybackStarted, playableLines]);
  const overlayLine = playableLines[Math.max(0, Math.min(playableLines.length - 1, readLinePosition - 1))]?.line;

  const [error, setError] = useState<string | null>(null);

  const playerRef = useRef<PlayerHandle>(null);
  const updateGameProgress = useCallback((current: number, total: number) => {
    setGameProgress((previous) =>
      previous.current === current && previous.total === total ? previous : { current, total },
    );
  }, []);
  const chooseGameMode = useCallback((mode: GameSettings["mode"]) => {
    setGameSettings((previous) => ({ ...previous, mode }));
    setView("play");
    setGameStartRequest((request) => request + 1);
  }, [setGameSettings, setView]);

  const pausePlayer = useCallback(() => {
    playerRef.current?.pause();
  }, []);
  const handlePlayingChange = useCallback((isPlaying: boolean) => {
    if (isPlaying) {
      setHasPlaybackStarted(true);
      setVideoUnavailable(false);
    }
  }, []);
  const handlePlayerError = useCallback((errorCode: number) => {
    if (errorCode !== 100 && errorCode !== 101 && errorCode !== 150) return false;
    setVideoUnavailable(true);
    return true;
  }, []);
  function playFrom(seconds: number) {
    playerRef.current?.seekTo(seconds);
    playerRef.current?.play();
  }

  useEffect(() => {
    const target = Number(searchParams.get("t"));
    if (!Number.isFinite(target) || target < 0 || lines.length === 0) return;
    const timeoutId = window.setTimeout(() => {
      playerRef.current?.seekTo(target);
      playerRef.current?.play();
    }, 300);
    return () => window.clearTimeout(timeoutId);
  }, [lines.length, searchParams]);

  const playGameLine = useCallback((seconds: number) => {
    const player = playerRef.current;
    if (!player) return;

    player.seekTo(Math.max(0, seconds - AUDIO_START_BUFFER_SECONDS));
    player.play();
  }, []);
  const playEditedLine = useCallback((seconds: number, _lineIndex: number, duration: number) => {
    playerRef.current?.playRange(seconds, seconds + duration);
  }, []);

  function showVideo(newLines: LyricLine[], title: string) {
    setSongDbId(null);
    setSongOwnerId(null);
    setMediaTitle(title);
    setLines(newLines);
    setCurrentTime(0);
    setHasPlaybackStarted(false);
  }

  async function handleLoad(id: string, title: string, artist: string) {
    setError(null);
    setHasHardcodedSubs(false);
    try {
      const db = getSupabaseBrowserClient();
      if (db) {
        const { data: song, error: songError } = await db
          .from("songs")
          .select("id,title,created_by,transcripts(lines_json,has_hardcoded_subs)")
          .eq("youtube_id", id)
          .maybeSingle();
        if (songError) throw new Error(t("home.loadError"));

        if (song) {
          const related = song.transcripts;
          const transcript = Array.isArray(related) ? related[0] : related;
          if (!transcript || !Array.isArray(transcript.lines_json)) {
            throw new Error(t("home.loadError"));
          }
          showVideo(transcript.lines_json as unknown as LyricLine[], song.title || title);
          setSongDbId(song.id);
          setSongOwnerId(song.created_by);
          setHasHardcodedSubs(transcript.has_hardcoded_subs);
          return;
        }
      }

      const transcriptParams = new URLSearchParams({ videoId: id, lang: sourceLanguage });
      if (title) transcriptParams.set("title", title);
      if (artist) transcriptParams.set("artist", artist);
      const response = await fetch(`/api/transcript?${transcriptParams.toString()}`);
      const raw = await response.text();
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error(
          t("home.serverNonJson", { status: response.status }),
        );
      }

      if (!response.ok) {
        throw new Error(t("home.loadError"));
      }

      const newLines = json as LyricLine[];
      showVideo(newLines, title);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("home.unknownError"));
    }
  }

  const initialLoadKeyRef = useRef("");
  useEffect(() => {
    if (authLoading) return;
    const id = routeVideoId || DEMO_VIDEO_ID;
    const requestKey = `${id}:${sourceLanguage}:${userId ?? "guest"}:${lyricsTitle}:${lyricsArtist}`;
    if (initialLoadKeyRef.current === requestKey) return;
    initialLoadKeyRef.current = requestKey;
    void handleLoad(id, lyricsTitle, lyricsArtist);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, sourceLanguage, routeVideoId, userId, lyricsTitle, lyricsArtist]);
  const canEditSong = Boolean(songDbId && userId && songOwnerId === userId);

  return (
    <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-3 pt-1 sm:px-4 sm:pb-5 sm:pt-6 xl:gap-4">
      <LearningPageSidebar side="left" />
      <section className="min-w-0 pb-2 xl:col-start-2 xl:row-start-1">
      <DailyPlanLauncher />
      <header className="mb-3 w-full">
        <h1 title={mediaTitle || t("media.trainingTitle")} className="truncate text-xl font-bold tracking-tight sm:text-2xl">{mediaTitle || t("media.trainingTitle")}</h1>
        <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("media.trainingSubtitle")}</p>
      </header>
      {error && <p role="alert" className="mb-3 w-full text-sm text-destructive">{error}</p>}
      {videoUnavailable && <p role="status" className="mb-3 w-full text-sm text-muted-foreground">{t("media.videoUnavailable")}</p>}

      <div className="mt-1 flex w-full flex-col gap-3">
        <LearningModeControls
          view={view}
          gameMode={gameSettings.mode}
          onRead={() => {
            pausePlayer();
            setView("read");
          }}
          onGameMode={chooseGameMode}
        />

        <div className="flex flex-col gap-1">
          <p className="text-right text-xs text-muted-foreground" aria-live="polite">
            {t("game.line", { ...gameProgress, current: view === "read" ? readLinePosition : gameProgress.current })}
          </p>
          <YouTubePlayer key={videoId} ref={playerRef} videoId={videoId} snippetRange={overlayLine ? { start: overlayLine.start, end: overlayLine.start + overlayLine.duration } : undefined} hasHardcodedSubs={hasHardcodedSubs} onTimeUpdate={setCurrentTime} onPlayingChange={handlePlayingChange} onPlayerError={handlePlayerError} />
        </div>
        <TrainingStatsBar />

        <div className={view === "read" ? "w-full" : "hidden"}>
          <InteractiveLyrics
            lines={lines}
            currentTime={currentTime}
            youtubeId={videoId}
            songId={songDbId}
            canEdit={canEditSong}
            onSeek={playFrom}
            onPause={pausePlayer}
            onEditPlayLine={playEditedLine}
            onLineSaved={(save) => {
              if (save.lines) {
                setLines(save.lines);
                return;
              }
              const byIndex = new Map(save.updates.map(({ lineIndex, line }) => [lineIndex, line]));
              setLines((current) => current.map((line, index) => byIndex.get(index) ?? line));
            }}
          />
        </div>
        <div className={view === "play" ? "" : "hidden"}>
          <GameMode active={view === "play"} hasPlaybackStarted={hasPlaybackStarted} startRequest={gameStartRequest} key={videoId} lines={lines} currentTime={currentTime} youtubeId={videoId} songId={songDbId} canEdit={canEditSong} onLineSaved={(save: TranscriptEditSave) => {
            if (save.lines) {
              setLines(save.lines);
              return;
            }
            const byIndex = new Map(save.updates.map(({ lineIndex, line }) => [lineIndex, line]));
            setLines((current) => current.map((line, index) => byIndex.get(index) ?? line));
          }} settings={gameSettings} onDifficultyChange={(difficulty) => setGameSettings((previous) => ({ ...previous, difficulty }))} onProgressChange={updateGameProgress} onPlayLine={playGameLine} onEditPlayLine={playEditedLine} onPauseAtBoundary={pausePlayer} onPause={pausePlayer} />
        </div>
      </div>
      </section>
      <LearningPageSidebar side="right" />
    </main>
  );
}
