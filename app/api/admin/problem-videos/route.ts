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
  const [songsResult, itemsResult] = await Promise.all([
    db.from("songs").select("id,youtube_id,title,broken_at").not("broken_at", "is", null).order("broken_at", { ascending: false }),
    db.from("collection_items").select("id,collection_id,song_id,video_id,video_title,line_text,broken_at").not("broken_at", "is", null).order("broken_at", { ascending: false }),
  ]);
  if (songsResult.error || itemsResult.error) {
    console.error("[api/admin/problem-videos] Could not load broken content", { songs: songsResult.error?.code, items: itemsResult.error?.code });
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
  const brokenIds = new Set(songs.map((song) => song.id));
  const brokenVideoIds = new Set(songs.map((song) => song.youtube_id));
  return NextResponse.json({
    videos: songs.map((song) => ({
      ...song,
      items: items.filter((item) => item.video_id === song.youtube_id || item.song_id === song.id)
        .map((item) => ({ ...item, player_video_id: item.video_id ?? (item.song_id ? songVideoIds.get(item.song_id) : null) ?? null, collection_title: titles.get(item.collection_id) ?? "" })),
    })),
    orphans: items.filter((item) => !brokenVideoIds.has(item.video_id ?? "") && !(item.song_id && brokenIds.has(item.song_id)))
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
      db.from("songs").update({ broken_at: null }).not("broken_at", "is", null),
      db.from("collection_items").update({ broken_at: null }).not("broken_at", "is", null),
    ]);
    error = results.find((result) => result.error)?.error ?? null;
  } else if (body.action === "restore-video" && typeof body.videoId === "string" && VIDEO_ID_PATTERN.test(body.videoId)) {
    const { data: songs, error: songLoadError } = await db.from("songs").select("id").eq("youtube_id", body.videoId);
    if (songLoadError) error = songLoadError;
    else {
      const songIds = (songs ?? []).map((song) => song.id);
      const songResult = await db.from("songs").update({ broken_at: null }).eq("youtube_id", body.videoId);
      const itemResults = await Promise.all([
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
