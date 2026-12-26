import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

async function adminDb() {
  const db = await createSupabaseServerClient();
  if (!db) return { response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) } as const;
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user || user.is_anonymous) {
    return { response: NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 }) } as const;
  }
  if (user.app_metadata?.role !== "admin") {
    return { response: NextResponse.json({ error: "ADMIN_REQUIRED" }, { status: 403 }) } as const;
  }
  return { db } as const;
}

export async function GET() {
  const auth = await adminDb();
  if ("response" in auth) return auth.response;
  const { db } = auth;
  const [songsResult, itemsResult, statsResult] = await Promise.all([
    db.from("songs").select("id,youtube_id,title,broken_at,error_count,last_error_code,last_error_at").or("error_count.gt.0,broken_at.not.is.null").order("error_count", { ascending: false }).order("last_error_at", { ascending: false }),
    db.from("collection_items").select("id,collection_id,song_id,video_id,video_title,line_text,broken_at").order("created_at", { ascending: false }),
    db.from("youtube_video_error_stats").select("video_id,error_count,last_error_code,last_error_at").gt("error_count", 0).order("error_count", { ascending: false }).order("last_error_at", { ascending: false }),
  ]);
  if (songsResult.error || itemsResult.error || statsResult.error) {
    console.error("[api/admin/problem-videos] Could not load broken content", { songs: songsResult.error?.code, items: itemsResult.error?.code, stats: statsResult.error?.code });
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }

  const items = itemsResult.data ?? [];
  const collectionIds = [...new Set(items.map((item) => item.collection_id))];
  const songIds = [...new Set(items.flatMap((item) => item.song_id ? [item.song_id] : []))];
  const collectionsResult = collectionIds.length
    ? await db.from("word_collections").select("id,title").in("id", collectionIds)
    : { data: [], error: null };
  if (collectionsResult.error) return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  const linkedSongsResult = songIds.length
    ? await db.from("songs").select("id,youtube_id").in("id", songIds)
    : { data: [], error: null };
  if (linkedSongsResult.error) return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  const titles = new Map((collectionsResult.data ?? []).map((collection) => [collection.id, collection.title]));
  const songVideoIds = new Map((linkedSongsResult.data ?? []).map((song) => [song.id, song.youtube_id]));
  const songs = songsResult.data ?? [];
  const videoMap = new Map<string, { id: string; youtube_id: string; title: string; broken_at: string | null; error_count: number; last_error_code: number | null; last_error_at: string | null }>();
  for (const song of songs) videoMap.set(song.youtube_id, { id: song.id, youtube_id: song.youtube_id, title: song.title, broken_at: song.broken_at, error_count: song.error_count, last_error_code: song.last_error_code, last_error_at: song.last_error_at });
  for (const stat of statsResult.data ?? []) {
    const video = videoMap.get(stat.video_id);
    videoMap.set(stat.video_id, { id: video?.id ?? stat.video_id, youtube_id: stat.video_id, title: video?.title ?? items.find((item) => item.video_id === stat.video_id)?.video_title ?? stat.video_id, broken_at: video?.broken_at ?? null, error_count: stat.error_count, last_error_code: stat.last_error_code, last_error_at: stat.last_error_at });
  }
  const brokenIds = new Set(songs.map((song) => song.id));
  const brokenVideoIds = new Set(videoMap.keys());
  return NextResponse.json({
    videos: [...videoMap.values()].sort((a, b) => b.error_count - a.error_count || (b.last_error_at ?? "").localeCompare(a.last_error_at ?? "")).map((video) => ({
      ...video,
      items: items.filter((item) => item.video_id === video.youtube_id || item.song_id === video.id)
        .map((item) => ({ ...item, player_video_id: item.video_id ?? (item.song_id ? songVideoIds.get(item.song_id) : null) ?? video.youtube_id, collection_title: titles.get(item.collection_id) ?? "" })),
    })),
    orphans: items.filter((item) => item.broken_at && !brokenVideoIds.has(item.video_id ?? "") && !(item.song_id && brokenIds.has(item.song_id)))
      .map((item) => ({ ...item, player_video_id: item.video_id ?? (item.song_id ? songVideoIds.get(item.song_id) : null) ?? null, collection_title: titles.get(item.collection_id) ?? "" })),
  });
}

export async function PATCH(request: Request) {
  const auth = await adminDb();
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => null) as { action?: unknown; videoId?: unknown; itemId?: unknown } | null;
  if (!body || typeof body.action !== "string") return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const { db } = auth;
  let error: { code?: string } | null = null;
  if (body.action === "restore-all") {
    const results = await Promise.all([
      db.from("songs").update({ broken_at: null, error_count: 0 }).or("error_count.gt.0,broken_at.not.is.null"),
      db.from("collection_items").update({ broken_at: null }).not("broken_at", "is", null),
      db.from("youtube_video_error_stats").update({ error_count: 0 }).gt("error_count", 0),
      db.from("youtube_error_reports").delete().neq("video_id", ""),
    ]);
    error = results.find((result) => result.error)?.error ?? null;
  } else if (body.action === "restore-video" && typeof body.videoId === "string" && VIDEO_ID_PATTERN.test(body.videoId)) {
    const { data: songs, error: songLoadError } = await db.from("songs").select("id").eq("youtube_id", body.videoId);
    if (songLoadError) error = songLoadError;
    else {
      const songIds = (songs ?? []).map((song) => song.id);
      const songResult = await db.from("songs").update({ broken_at: null, error_count: 0 }).eq("youtube_id", body.videoId);
      const itemResults = await Promise.all([
        db.from("youtube_video_error_stats").update({ error_count: 0 }).eq("video_id", body.videoId),
        db.from("youtube_error_reports").delete().eq("video_id", body.videoId),
        db.from("collection_items").update({ broken_at: null }).eq("video_id", body.videoId),
        ...(songIds.length ? [db.from("collection_items").update({ broken_at: null }).in("song_id", songIds)] : []),
      ]);
      error = songResult.error ?? itemResults.find((result) => result.error)?.error ?? null;
    }
  } else if (body.action === "restore-item" && typeof body.itemId === "string" && UUID_PATTERN.test(body.itemId)) {
    error = (await db.from("collection_items").update({ broken_at: null }).eq("id", body.itemId)).error;
  } else {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  if (error) {
    console.error("[api/admin/problem-videos] Could not restore content", { code: error.code });
    return NextResponse.json({ error: "UPDATE_FAILED" }, { status: 500 });
  }
  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const auth = await adminDb();
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => null) as { scope?: unknown; videoId?: unknown; itemId?: unknown } | null;
  if (!body) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const { db } = auth;
  if (body.scope === "item" && typeof body.itemId === "string" && UUID_PATTERN.test(body.itemId)) {
    const { error } = await db.from("collection_items").delete().eq("id", body.itemId);
    if (error) return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
    return NextResponse.json({ deleted: true });
  }
  if (body.scope === "video" && typeof body.videoId === "string" && VIDEO_ID_PATTERN.test(body.videoId)) {
    const { data: songs, error: songLoadError } = await db.from("songs").select("id").eq("youtube_id", body.videoId);
    if (songLoadError) return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
    const songIds = (songs ?? []).map((song) => song.id);
    const statsDelete = await db.from("youtube_video_error_stats").delete().eq("video_id", body.videoId);
    if (statsDelete.error) return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
    const reportDelete = await db.from("youtube_error_reports").delete().eq("video_id", body.videoId);
    if (reportDelete.error) return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
    const itemDelete = await db.from("collection_items").delete().eq("video_id", body.videoId);
    if (itemDelete.error) return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
    if (songIds.length) {
      const linkedDelete = await db.from("collection_items").delete().in("song_id", songIds);
      if (linkedDelete.error) return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
      const songDelete = await db.from("songs").delete().in("id", songIds);
      if (songDelete.error) return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
    }
    return NextResponse.json({ deleted: true });
  }
  return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
}
