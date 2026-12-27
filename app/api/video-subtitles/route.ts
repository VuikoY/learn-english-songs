import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { parseWordCollectionItemId, parseWordCollectionRefs } from "@/lib/wordCollectionRefs";

const VIDEO_ID_PATTERN = /^[\w-]{11}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

async function getAuthorizedVideo(request: Request, requireEdit = false) {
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
    (collectionId && !UUID_PATTERN.test(collectionId))) {
    return { response: NextResponse.json({ code: "INVALID_VIDEO" }, { status: 400 }) } as const;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return { response: NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 }) } as const;

  let collectionLanguage: string | null = null;
  let ownsCollectionItem = false;
  if (collectionId && itemId) {
    const ref = parseWordCollectionItemId(itemId);
    if (!ref || ref.video_id !== videoId) return { response: NextResponse.json({ code: "INVALID_VIDEO" }, { status: 400 }) } as const;
    const { data: collection, error: collectionError } = await admin.from("word_collections")
      .select("id,user_id,source_language,items_jsonb")
      .eq("id", collectionId)
      .maybeSingle();
    if (collectionError) {
      console.error("[api/video-subtitles] Could not verify collection ownership", { code: collectionError.code });
      return { response: NextResponse.json({ code: "ACCESS_CHECK_FAILED" }, { status: 500 }) } as const;
    }
    if (!collection) return { response: NextResponse.json({ code: "VIDEO_NOT_FOUND" }, { status: 404 }) } as const;
    const containsRef = parseWordCollectionRefs(collection.items_jsonb)
      .some((candidate) => candidate.video_id === ref.video_id && candidate.line_id === ref.line_id);
    if (!containsRef) return { response: NextResponse.json({ code: "VIDEO_NOT_FOUND" }, { status: 404 }) } as const;
    collectionLanguage = collection.source_language;
    ownsCollectionItem = Boolean(signedInUser && collection.user_id === signedInUser.id);
  }

  const { data: song, error: songError } = await admin.from("songs")
    .select("id,created_by,language")
    .eq("youtube_id", videoId)
    .maybeSingle();
  if (songError) {
    console.error("[api/video-subtitles] Could not load video metadata", { code: songError.code });
    return { response: NextResponse.json({ code: "VIDEO_LOOKUP_FAILED" }, { status: 500 }) } as const;
  }
  if (!song && !collectionLanguage) return { response: NextResponse.json({ code: "VIDEO_NOT_FOUND" }, { status: 404 }) } as const;

  const isAdmin = signedInUser?.app_metadata?.role === "admin";
  const canEdit = Boolean(signedInUser && (isAdmin || song?.created_by === signedInUser.id || ownsCollectionItem));
  if (requireEdit && !canEdit) return { response: NextResponse.json({ code: "FORBIDDEN" }, { status: 403 }) } as const;
  return { admin, song, videoId, collectionLanguage, canEdit } as const;
}

export async function GET(request: Request) {
  const access = await getAuthorizedVideo(request);
  if ("response" in access) return access.response;
  let query = access.admin.from("transcripts")
    .select("language,has_hardcoded_subs")
    .eq("video_id", access.videoId);
  if (access.collectionLanguage) query = query.eq("language", access.collectionLanguage);
  const { data, error } = await query;
  if (error) {
    console.error("[api/video-subtitles] Could not load transcript subtitle flag", { code: error.code });
    return NextResponse.json({ code: "VIDEO_LOOKUP_FAILED" }, { status: 500 });
  }
  const preferred = data?.find((transcript) => transcript.language === access.song?.language);
  const hasHardcodedSubs = preferred?.has_hardcoded_subs ?? data?.some((transcript) => transcript.has_hardcoded_subs) ?? false;
  return NextResponse.json({ hasHardcodedSubs, canEdit: access.canEdit }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const record = typeof body === "object" && body !== null ? body as Record<string, unknown> : null;
  if (typeof record?.hasHardcodedSubs !== "boolean") return NextResponse.json({ code: "INVALID_VIDEO_FLAG" }, { status: 400 });

  const url = new URL(request.url);
  url.searchParams.set("videoId", typeof record.videoId === "string" ? record.videoId : "");
  if (typeof record.collectionId === "string") url.searchParams.set("collectionId", record.collectionId);
  if (typeof record.itemId === "string") url.searchParams.set("itemId", record.itemId);
  const access = await getAuthorizedVideo(new Request(url), true);
  if ("response" in access) return access.response;

  const { data: updated, error } = await access.admin.from("transcripts")
    .update({ has_hardcoded_subs: record.hasHardcodedSubs })
    .eq("video_id", access.videoId)
    .select("id");
  if (error) {
    console.error("[api/video-subtitles] Could not update transcript subtitle flag", { code: error.code });
    return NextResponse.json({ code: "VIDEO_UPDATE_FAILED" }, { status: 500 });
  }
  if (!updated?.length) {
    const language = access.collectionLanguage ?? access.song?.language;
    if (!language) return NextResponse.json({ code: "VIDEO_NOT_FOUND" }, { status: 404 });
    const { error: insertError } = await access.admin.from("transcripts").insert({
      song_id: access.song?.id ?? null,
      video_id: access.videoId,
      language,
      lines_json: [],
      has_hardcoded_subs: record.hasHardcodedSubs,
    });
    if (insertError) {
      console.error("[api/video-subtitles] Could not create transcript subtitle flag", { code: insertError.code });
      return NextResponse.json({ code: "VIDEO_UPDATE_FAILED" }, { status: 500 });
    }
  }
  return NextResponse.json({ updated: true, videoId: access.videoId, hasHardcodedSubs: record.hasHardcodedSubs });
}
