import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const VIDEO_ID_PATTERN = /^[\w-]{11}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

async function getAuthorizedSong(request: Request, requireEdit = false) {
  const db = await createSupabaseServerClient();
  if (!db) return { response: NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 }) } as const;
  const { data: { user }, error: authError } = await db.auth.getUser();
  const signedInUser = !authError && user && !user.is_anonymous ? user : null;
  if (requireEdit && !signedInUser) return { response: NextResponse.json({ code: "AUTH_REQUIRED" }, { status: 401 }) } as const;

  const url = new URL(request.url);
  const videoId = url.searchParams.get("videoId") ?? "";
  const collectionId = url.searchParams.get("collectionId");
  const itemId = url.searchParams.get("itemId");
  if (!VIDEO_ID_PATTERN.test(videoId) || Boolean(collectionId) !== Boolean(itemId) ||
    (collectionId && !UUID_PATTERN.test(collectionId)) || (itemId && !UUID_PATTERN.test(itemId))) {
    return { response: NextResponse.json({ code: "INVALID_VIDEO" }, { status: 400 }) } as const;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return { response: NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 }) } as const;
  let item: { id: string; song_id: string | null; video_id: string | null; video_title: string | null; source_language: string } | null = null;
  let validCollectionItem = false;
  let ownsCollectionItem = false;
  if (collectionId && itemId) {
    const { data: itemData, error: itemError } = await admin.from("collection_items")
      .select("id,song_id,video_id,video_title,source_language")
      .eq("id", itemId)
      .eq("collection_id", collectionId)
      .maybeSingle();
    const { data: collection, error: collectionError } = signedInUser
      ? await admin.from("word_collections")
        .select("id")
        .eq("id", collectionId)
        .eq("user_id", signedInUser.id)
        .maybeSingle()
      : { data: null, error: null };
    if (itemError || collectionError) {
      console.error("[api/video-subtitles] Could not verify collection ownership", { code: itemError?.code ?? collectionError?.code });
      return { response: NextResponse.json({ code: "ACCESS_CHECK_FAILED" }, { status: 500 }) } as const;
    }
    item = itemData;
    validCollectionItem = Boolean(item && item.video_id === videoId);
    ownsCollectionItem = Boolean(collection && validCollectionItem);
    if (requireEdit && !ownsCollectionItem) return { response: NextResponse.json({ code: "FORBIDDEN" }, { status: 403 }) } as const;
  }

  const { data: song, error: songError } = await admin.from("songs")
    .select("id,created_by,has_hardcoded_subs")
    .eq("youtube_id", videoId)
    .maybeSingle();
  if (songError) {
    console.error("[api/video-subtitles] Could not load video metadata", { code: songError.code });
    return { response: NextResponse.json({ code: "VIDEO_LOOKUP_FAILED" }, { status: 500 }) } as const;
  }
  if (!song && !validCollectionItem) return { response: NextResponse.json({ code: "VIDEO_NOT_FOUND" }, { status: 404 }) } as const;

  const isAdmin = signedInUser?.app_metadata?.role === "admin";
  const canEdit = Boolean(signedInUser && (isAdmin || song?.created_by === signedInUser.id || ownsCollectionItem));
  if (requireEdit && !canEdit) {
    return { response: NextResponse.json({ code: "FORBIDDEN" }, { status: 403 }) } as const;
  }
  return { admin, song, item, videoId, canEdit, userId: signedInUser?.id ?? null } as const;
}

export async function GET(request: Request) {
  const access = await getAuthorizedSong(request);
  if ("response" in access) return access.response;
  return NextResponse.json({ hasHardcodedSubs: access.song?.has_hardcoded_subs ?? false, canEdit: access.canEdit }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const record = typeof body === "object" && body !== null ? body as Record<string, unknown> : null;
  if (typeof record?.hasHardcodedSubs !== "boolean") return NextResponse.json({ code: "INVALID_VIDEO_FLAG" }, { status: 400 });

  const url = new URL(request.url);
  url.searchParams.set("videoId", typeof record.videoId === "string" ? record.videoId : "");
  if (typeof record.collectionId === "string") url.searchParams.set("collectionId", record.collectionId);
  if (typeof record.itemId === "string") url.searchParams.set("itemId", record.itemId);
  const access = await getAuthorizedSong(new Request(url), true);
  if ("response" in access) return access.response;
  if (!access.song && access.item && access.userId) {
    const { error: insertError } = await access.admin.from("songs").upsert({
      youtube_id: access.videoId,
      title: access.item.video_title ?? access.videoId,
      language: access.item.source_language,
      created_by: access.userId,
      is_public: false,
      has_hardcoded_subs: record.hasHardcodedSubs,
    }, { onConflict: "youtube_id", ignoreDuplicates: true });
    if (insertError) {
      console.error("[api/video-subtitles] Could not initialize video metadata", { code: insertError.code });
      return NextResponse.json({ code: "VIDEO_UPDATE_FAILED" }, { status: 500 });
    }
  }
  const { data: song, error: songError } = await access.admin.from("songs")
    .select("id")
    .eq("youtube_id", access.videoId)
    .maybeSingle();
  if (songError || !song) {
    console.error("[api/video-subtitles] Could not resolve video metadata", { code: songError?.code });
    return NextResponse.json({ code: "VIDEO_UPDATE_FAILED" }, { status: 500 });
  }
  const { error } = await access.admin.from("songs").update({ has_hardcoded_subs: record.hasHardcodedSubs }).eq("id", song.id);
  if (error) {
    console.error("[api/video-subtitles] Could not update video subtitle flag", { code: error.code });
    return NextResponse.json({ code: "VIDEO_UPDATE_FAILED" }, { status: 500 });
  }
  return NextResponse.json({ updated: true, videoId: access.videoId, hasHardcodedSubs: record.hasHardcodedSubs });
}
