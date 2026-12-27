import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseWordCollectionItemId, parseWordCollectionRefs, wordCollectionItemId } from "@/lib/wordCollectionRefs";

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const response = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function adminDb() {
  const db = await createSupabaseServerClient();
  if (!db) return { response: response("SERVICE_UNAVAILABLE", 503) } as const;
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user || user.is_anonymous) return { response: response("AUTH_REQUIRED", 401) } as const;
  if (user.app_metadata?.role !== "admin") return { response: response("ADMIN_REQUIRED", 403) } as const;
  const admin = createSupabaseAdminClient();
  if (!admin) return { response: response("SERVICE_UNAVAILABLE", 503) } as const;
  return { admin } as const;
}

export async function GET() {
  const auth = await adminDb();
  if ("response" in auth) return auth.response;
  const { admin } = auth;
  const [songsResult, transcriptStatusResult, statsResult, collectionsResult] = await Promise.all([
    admin.from("songs").select("id,youtube_id,title,error_count,last_error_code,last_error_at").gt("error_count", 0),
    admin.from("transcripts").select("video_id,language,lines_json,broken_at").not("broken_at", "is", null),
    admin.from("youtube_video_error_stats").select("video_id,error_count,last_error_code,last_error_at").gt("error_count", 0),
    admin.from("word_collections").select("id,title,source_language,items_jsonb"),
  ]);
  if (songsResult.error || transcriptStatusResult.error || statsResult.error || collectionsResult.error) {
    console.error("[api/admin/problem-videos] Could not load broken content", {
      songs: songsResult.error?.code,
      transcripts: transcriptStatusResult.error?.code,
      stats: statsResult.error?.code,
      collections: collectionsResult.error?.code,
    });
    return response("LOAD_FAILED", 500);
  }

  const videoIds = new Set<string>([
    ...(songsResult.data ?? []).map((song) => song.youtube_id),
    ...(transcriptStatusResult.data ?? []).flatMap((transcript) => transcript.video_id ? [transcript.video_id] : []),
    ...(statsResult.data ?? []).map((stat) => stat.video_id),
  ]);
  const [videoMetadataResult, transcriptsResult] = videoIds.size
    ? await Promise.all([
      admin.from("songs").select("id,youtube_id,title").in("youtube_id", [...videoIds]),
      admin.from("transcripts").select("video_id,language,lines_json,broken_at").in("video_id", [...videoIds]),
    ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (videoMetadataResult.error || transcriptsResult.error) {
    console.error("[api/admin/problem-videos] Could not load video metadata", {
      songs: videoMetadataResult.error?.code,
      transcripts: transcriptsResult.error?.code,
    });
    return response("LOAD_FAILED", 500);
  }

  const songByVideo = new Map((videoMetadataResult.data ?? []).map((song) => [song.youtube_id, song]));
  const transcriptRows = transcriptsResult.data ?? [];
  const videos = new Map<string, {
    id: string;
    youtube_id: string;
    title: string;
    broken_at: string | null;
    error_count: number;
    last_error_code: number | null;
    last_error_at: string | null;
    items: {
      id: string;
      collection_id: string;
      collection_title: string;
      language: string;
      video_id: string;
      line_text: string;
      broken_at: string | null;
      player_video_id: string;
    }[];
  }>();

  for (const videoId of videoIds) {
    const song = songByVideo.get(videoId);
    const songStats = (songsResult.data ?? []).find((item) => item.youtube_id === videoId);
    const stats = (statsResult.data ?? []).find((item) => item.video_id === videoId);
    const brokenAt = transcriptRows
      .filter((transcript) => transcript.video_id === videoId && transcript.broken_at)
      .map((transcript) => transcript.broken_at as string)
      .sort()
      .at(-1) ?? null;
    videos.set(videoId, {
      id: song?.id ?? videoId,
      youtube_id: videoId,
      title: song?.title ?? videoId,
      broken_at: brokenAt,
      error_count: stats?.error_count ?? songStats?.error_count ?? 0,
      last_error_code: stats?.last_error_code ?? songStats?.last_error_code ?? null,
      last_error_at: stats?.last_error_at ?? songStats?.last_error_at ?? null,
      items: [],
    });
  }

  for (const collection of collectionsResult.data ?? []) {
    const refs = parseWordCollectionRefs(collection.items_jsonb);
    for (const ref of refs) {
      const video = videos.get(ref.video_id);
      if (!video) continue;
      const transcript = transcriptRows.find((row) => row.video_id === ref.video_id && row.language === collection.source_language)
        ?? (transcriptsResult.data ?? []).find((row) => row.video_id === ref.video_id && row.language === collection.source_language);
      const line = Array.isArray(transcript?.lines_json)
        ? transcript.lines_json.find((candidate) =>
          typeof candidate === "object" && candidate !== null && !Array.isArray(candidate) &&
          "id" in candidate && candidate.id === ref.line_id &&
          "text" in candidate && typeof candidate.text === "string",
        )
        : undefined;
      if (!transcript || !line || typeof line !== "object" || !("text" in line) || typeof line.text !== "string") continue;
      video.items.push({
        id: wordCollectionItemId(ref),
        collection_id: collection.id,
        collection_title: collection.title,
        language: collection.source_language,
        video_id: ref.video_id,
        line_text: line.text,
        broken_at: transcript.broken_at,
        player_video_id: ref.video_id,
      });
    }
  }

  return NextResponse.json({
    videos: [...videos.values()]
      .sort((left, right) => right.error_count - left.error_count || (right.last_error_at ?? "").localeCompare(left.last_error_at ?? "")),
    orphans: [],
  });
}

export async function PATCH(request: Request) {
  const auth = await adminDb();
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => null) as {
    action?: unknown;
    videoId?: unknown;
    language?: unknown;
  } | null;
  if (!body || typeof body.action !== "string") return response("INVALID_INPUT");
  const { admin } = auth;
  let error: { code?: string } | null = null;

  if (body.action === "restore-all") {
    const results = await Promise.all([
      admin.from("transcripts").update({ broken_at: null }).not("broken_at", "is", null),
      admin.from("songs").update({ error_count: 0 }).gt("error_count", 0),
      admin.from("youtube_video_error_stats").update({ error_count: 0 }).gt("error_count", 0),
      admin.from("youtube_error_reports").delete().neq("video_id", ""),
    ]);
    error = results.find((result) => result.error)?.error ?? null;
  } else if (body.action === "restore-video" && typeof body.videoId === "string" && VIDEO_ID_PATTERN.test(body.videoId)) {
    const results = await Promise.all([
      admin.from("transcripts").update({ broken_at: null }).eq("video_id", body.videoId).not("broken_at", "is", null),
      admin.from("songs").update({ error_count: 0 }).eq("youtube_id", body.videoId),
      admin.from("youtube_video_error_stats").update({ error_count: 0 }).eq("video_id", body.videoId),
      admin.from("youtube_error_reports").delete().eq("video_id", body.videoId),
    ]);
    error = results.find((result) => result.error)?.error ?? null;
  } else if (
    body.action === "restore-item" &&
    typeof body.videoId === "string" && VIDEO_ID_PATTERN.test(body.videoId) &&
    typeof body.language === "string"
  ) {
    error = (await admin.from("transcripts").update({ broken_at: null })
      .eq("video_id", body.videoId).eq("language", body.language)).error;
  } else {
    return response("INVALID_INPUT");
  }
  if (error) {
    console.error("[api/admin/problem-videos] Could not restore content", { code: error.code });
    return response("UPDATE_FAILED", 500);
  }
  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const auth = await adminDb();
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => null) as {
    scope?: unknown;
    videoId?: unknown;
    itemId?: unknown;
    collectionId?: unknown;
  } | null;
  if (!body) return response("INVALID_INPUT");
  const { admin } = auth;

  if (body.scope === "item" && typeof body.collectionId === "string" && UUID_PATTERN.test(body.collectionId)) {
    const ref = parseWordCollectionItemId(body.itemId);
    if (!ref) return response("INVALID_INPUT");
    const { data: collection, error: loadError } = await admin.from("word_collections")
      .select("is_public,items_jsonb").eq("id", body.collectionId).maybeSingle();
    if (loadError || !collection) {
      console.error("[api/admin/problem-videos] Could not load collection for phrase deletion", { code: loadError?.code });
      return response("DELETE_FAILED", loadError ? 500 : 404);
    }
    const refs = parseWordCollectionRefs(collection.items_jsonb);
    const updatedRefs = refs.filter((item) => item.video_id !== ref.video_id || item.line_id !== ref.line_id);
    if (updatedRefs.length === refs.length) return response("ITEM_NOT_FOUND", 404);
    if (collection.is_public && updatedRefs.length < 3) return response("PUBLIC_COLLECTION_REQUIRES_THREE_ITEMS", 409);
    const { error } = await admin.from("word_collections").update({ items_jsonb: updatedRefs }).eq("id", body.collectionId);
    if (error) {
      console.error("[api/admin/problem-videos] Could not remove collection reference", { code: error.code });
      return response("DELETE_FAILED", 500);
    }
    return NextResponse.json({ deleted: true });
  }

  if (body.scope === "video" && typeof body.videoId === "string" && VIDEO_ID_PATTERN.test(body.videoId)) {
    const { data: collections, error: loadError } = await admin.from("word_collections").select("id,is_public,items_jsonb");
    if (loadError) {
      console.error("[api/admin/problem-videos] Could not load collections for video deletion", { code: loadError.code });
      return response("DELETE_FAILED", 500);
    }
    const updates: { id: string; refs: ReturnType<typeof parseWordCollectionRefs> }[] = [];
    let blockedByPublicMinimum = false;
    for (const collection of collections ?? []) {
      const refs = parseWordCollectionRefs(collection.items_jsonb);
      const filtered = refs.filter((ref) => ref.video_id !== body.videoId);
      if (filtered.length === refs.length) continue;
      if (collection.is_public && filtered.length < 3) {
        blockedByPublicMinimum = true;
        continue;
      }
      updates.push({ id: collection.id, refs: filtered });
    }
    if (blockedByPublicMinimum) return response("PUBLIC_COLLECTION_REQUIRES_THREE_ITEMS", 409);
    for (const update of updates) {
      const { error } = await admin.from("word_collections").update({ items_jsonb: update.refs }).eq("id", update.id);
      if (error) {
        console.error("[api/admin/problem-videos] Could not remove video collection references", { code: error.code });
        return response("DELETE_FAILED", 500);
      }
    }
    const reportResults = await Promise.all([
      admin.from("youtube_video_error_stats").delete().eq("video_id", body.videoId),
      admin.from("youtube_error_reports").delete().eq("video_id", body.videoId),
    ]);
    const reportError = reportResults.find((result) => result.error)?.error;
    if (reportError) {
      console.error("[api/admin/problem-videos] Could not delete video error reports", { code: reportError.code });
      return response("DELETE_FAILED", 500);
    }
    const { error: transcriptError } = await admin.from("transcripts").delete().eq("video_id", body.videoId);
    if (transcriptError) {
      console.error("[api/admin/problem-videos] Could not delete video transcripts", { code: transcriptError.code });
      return response("DELETE_FAILED", 500);
    }
    const { error: songError } = await admin.from("songs").delete().eq("youtube_id", body.videoId);
    if (songError) {
      console.error("[api/admin/problem-videos] Could not delete video catalog entries", { code: songError.code });
      return response("DELETE_FAILED", 500);
    }
    return NextResponse.json({ deleted: true });
  }
  return response("INVALID_INPUT");
}
