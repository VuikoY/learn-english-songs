import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ONBOARDING_COLLECTION_IDS } from "@/lib/onboarding-config";
import { isLearningLanguage } from "@/types/game";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createTranscriptLineId, ensureTranscriptLineIds } from "@/lib/transcriptLines";
import { parseWordCollectionRefs, wordCollectionItemId } from "@/lib/wordCollectionRefs";
import type { Json } from "@/types/supabase";

async function getAccountClient() {
  const db = await createSupabaseServerClient();
  if (!db) return { error: NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user || user.is_anonymous) {
    return { error: NextResponse.json({ code: "AUTH_REQUIRED" }, { status: 401 }) };
  }
  return { db, user };
}

function roundToTenth(value: number): number {
  return Number(value.toFixed(1));
}

export async function GET(request: Request) {
  const db = await createSupabaseServerClient();
  if (!db) return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError && authError.name !== "AuthSessionMissingError") {
    console.error("[api/word-collections] Could not verify session", { code: authError.code });
    return NextResponse.json({ code: "COLLECTIONS_FAILED" }, { status: 500 });
  }
  const account = user && !user.is_anonymous ? user : null;
  const scope = new URL(request.url).searchParams.get("scope");
  const params = new URL(request.url).searchParams;
  const language = params.get("language");
  if (language !== null && !isLearningLanguage(language)) {
    return NextResponse.json({ code: "INVALID_LANGUAGE" }, { status: 400 });
  }
  if (scope !== null && scope !== "public" && scope !== "mine") {
    return NextResponse.json({ code: "INVALID_SCOPE" }, { status: 400 });
  }

  if (scope === "public") {
    const { data, error: publicError } = await db.rpc("get_public_word_collections", {
      p_language: language,
      p_search: null,
      p_limit: 1000,
    });
    if (publicError) {
      console.error("[api/word-collections] Could not list public collections", { code: publicError.code });
      return NextResponse.json({ code: "COLLECTIONS_FAILED" }, { status: 500 });
    }
    const onboardingIds = new Set(Object.values(ONBOARDING_COLLECTION_IDS));
    const publicCollections = (data ?? []).filter((collection) => !onboardingIds.has(collection.id));
    const publicCollectionIds = publicCollections.map((collection) => collection.id);
    const { data: previewRows, error: previewError } = publicCollectionIds.length > 0
      ? await db.from("word_collections").select("id,items_jsonb,source_language").in("id", publicCollectionIds)
      : { data: [], error: null };
    if (previewError) {
      console.error("[api/word-collections] Could not load collection previews", { code: previewError.code });
      return NextResponse.json({ code: "COLLECTIONS_FAILED" }, { status: 500 });
    }
    const admin = createSupabaseAdminClient();
    if (!admin && (previewRows ?? []).some((collection) => parseWordCollectionRefs(collection.items_jsonb).length > 0)) {
      return NextResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
    }
    const transcriptDb = admin ?? db;
    const refs = (previewRows ?? []).flatMap((collection) => Array.isArray(collection.items_jsonb)
      ? collection.items_jsonb.flatMap((ref) => typeof ref === "object" && ref !== null && "video_id" in ref && typeof ref.video_id === "string" && "line_id" in ref && typeof ref.line_id === "string" ? [{ collection_id: collection.id, video_id: ref.video_id, line_id: ref.line_id, language: collection.source_language }] : []) : []);
    const refVideoIds = [...new Set(refs.map((ref) => ref.video_id))];
    const { data: transcriptRows, error: transcriptError } = refVideoIds.length
      ? await transcriptDb.from("transcripts").select("video_id,language,lines_json").in("video_id", refVideoIds)
      : { data: [], error: null };
    if (transcriptError) return NextResponse.json({ code: "COLLECTIONS_FAILED" }, { status: 500 });
    const previewVideoIds = new Map<string, string[]>();
    const previewPhrases = new Map<string, string[]>();
    const wordCountByCollection = new Map<string, number>();
    for (const ref of refs) {
      const transcript = (transcriptRows ?? []).find((row) => row.video_id === ref.video_id && row.language === ref.language);
      const line = Array.isArray(transcript?.lines_json) ? transcript.lines_json.find((candidate) => typeof candidate === "object" && candidate !== null && "id" in candidate && candidate.id === ref.line_id) : null;
      const lineText = typeof line === "object" && line !== null && "text" in line && typeof line.text === "string" ? line.text : "";
      if (!lineText.trim()) continue;
      const phrases = previewPhrases.get(ref.collection_id) ?? [];
      if (phrases.length < 3) {
        phrases.push(lineText.trim());
        previewPhrases.set(ref.collection_id, phrases);
      }
      const videos = previewVideoIds.get(ref.collection_id) ?? [];
      if (videos.length < 1) {
        videos.push(ref.video_id);
        previewVideoIds.set(ref.collection_id, videos);
      }
      const wordCount = lineText.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
      wordCountByCollection.set(ref.collection_id, (wordCountByCollection.get(ref.collection_id) ?? 0) + wordCount);
    }
    return NextResponse.json({
      collections: publicCollections.map((collection) => ({
        id: collection.id,
        title: collection.title,
        isPublic: collection.is_public,
        isOwner: false,
        sourceLanguage: collection.source_language,
        itemCount: Number(collection.item_count),
        favoriteCount: Number(collection.favorite_count),
        previewVideoIds: previewVideoIds.get(collection.id) ?? [],
        previewPhrases: previewPhrases.get(collection.id) ?? [],
        wordCount: wordCountByCollection.get(collection.id) ?? 0,
      })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  let query = db
    .from("word_collections")
    .select("id,title,is_public,user_id,source_language,created_at");
  if (scope === "mine") {
    if (!account) return NextResponse.json({ code: "AUTH_REQUIRED" }, { status: 401 });
    query = query.eq("user_id", account.id);
  } else if (account) {
    query = query.or(`is_public.eq.true,user_id.eq.${account.id}`);
  } else {
    query = query.eq("is_public", true);
  }
  if (language) query = query.eq("source_language", language);
  const { data, error: queryError } = await query.order("created_at", { ascending: false });
  if (queryError) {
    console.error("[api/word-collections] Could not list collections", { code: queryError.code });
    return NextResponse.json({ code: "COLLECTIONS_FAILED" }, { status: 500 });
  }

  const collectionIds = (data ?? []).map((collection) => collection.id);
  const { data: itemCounts, error: itemCountError } = collectionIds.length > 0
    ? await db.from("word_collections").select("id,items_jsonb").in("id", collectionIds)
    : { data: [], error: null };
  if (itemCountError) {
    console.error("[api/word-collections] Could not count collection snippets", { code: itemCountError.code });
    return NextResponse.json({ code: "COLLECTIONS_FAILED" }, { status: 500 });
  }
  const itemCountByCollection = new Map<string, number>();
  for (const item of itemCounts ?? []) {
    itemCountByCollection.set(item.id, Array.isArray(item.items_jsonb) ? item.items_jsonb.length : 0);
  }

  const { data: publicStats, error: publicStatsError } = collectionIds.length > 0
    ? await db.rpc("get_public_word_collections", { p_language: null, p_search: null, p_limit: 1000 })
    : { data: [], error: null };
  if (publicStatsError) {
    console.error("[api/word-collections] Could not load collection popularity", { code: publicStatsError.code });
    return NextResponse.json({ code: "COLLECTIONS_FAILED" }, { status: 500 });
  }
  const statsById = new Map((publicStats ?? []).map((collection) => [
    collection.id,
    { itemCount: Number(collection.item_count), favoriteCount: Number(collection.favorite_count) },
  ]));
  const collections = (data ?? []).map((collection) => ({
    id: collection.id,
    title: collection.title,
    isPublic: collection.is_public,
    isOwner: account?.id === collection.user_id,
    sourceLanguage: collection.source_language,
    itemCount: statsById.get(collection.id)?.itemCount ?? itemCountByCollection.get(collection.id) ?? 0,
    favoriteCount: statsById.get(collection.id)?.favoriteCount ?? 0,
  }));
  return NextResponse.json({ collections }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const auth = await getAccountClient();
  if ("error" in auth) return auth.error;

  const body: unknown = await request.json().catch(() => null);
  const record = typeof body === "object" && body !== null ? body as Record<string, unknown> : null;
  const title = record && typeof record.title === "string" ? record.title.trim() : "";
  const sourceLanguage = record?.sourceLanguage === undefined ? "en" : record.sourceLanguage;
  if (!isLearningLanguage(sourceLanguage)) {
    return NextResponse.json({ code: "INVALID_LANGUAGE" }, { status: 400 });
  }
  if (!title || title.length > 80) {
    return NextResponse.json({ code: "INVALID_TITLE" }, { status: 400 });
  }
  const snippets = record?.snippets;
  if (
    !Array.isArray(snippets) || snippets.length < 1 ||
    snippets.some((snippet) => {
      if (typeof snippet !== "object" || snippet === null) return true;
      const item = snippet as Record<string, unknown>;
      return typeof item.videoId !== "string" || !/^[\w-]{11}$/u.test(item.videoId) ||
        typeof item.videoTitle !== "string" || !item.videoTitle.trim() || item.videoTitle.length > 200 ||
        typeof item.text !== "string" || !item.text.trim() || item.text.length > 2000 ||
        typeof item.start !== "number" || !Number.isFinite(item.start) || item.start < 0 ||
        typeof item.duration !== "number" || !Number.isFinite(item.duration) || item.duration <= 0 ||
        item.duration > 600;
    })
  ) {
    return NextResponse.json({ code: "INVALID_ITEMS" }, { status: 400 });
  }

  const role = auth.user.app_metadata?.role === "admin" ? "admin" : "user";
  const wantsPublic = role === "admin" && record?.isPublic === true;
  if (wantsPublic && snippets.length < 3) {
    return NextResponse.json({ code: "PUBLIC_COLLECTION_REQUIRES_THREE_ITEMS" }, { status: 400 });
  }
  const { data, error } = await auth.db
    .from("word_collections")
    .insert({ user_id: auth.user.id, title, source_language: sourceLanguage, is_public: false })
    .select("id,title,is_public,source_language")
    .single();
  if (error || !data) {
    console.error("[api/word-collections] Could not create collection", { code: error?.code });
    return NextResponse.json({ code: "COLLECTION_CREATE_FAILED" }, { status: 500 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "COLLECTION_SAVE_FAILED" }, { status: 503 });
  const savedItems: { id: string; line_id: string; video_id: string; video_title: string; line_text: string; start_time: number; end_time: number }[] = [];
  for (const snippet of snippets) {
    const item = snippet as Record<string, unknown>;
    const videoId = item.videoId as string;
    const lineText = (item.text as string).trim();
    const start = roundToTenth(item.start as number);
    const duration = Math.max(0.1, roundToTenth(item.duration as number));
    const { data: transcript, error: transcriptError } = await admin.from("transcripts").select("id,lines_json").eq("video_id", videoId).eq("language", sourceLanguage).maybeSingle();
    if (transcriptError) return NextResponse.json({ code: "COLLECTION_SAVE_FAILED" }, { status: 500 });
    const lines = ensureTranscriptLineIds(transcript?.lines_json);
    let line = lines.find((candidate) =>
      typeof candidate === "object" && candidate !== null && !Array.isArray(candidate) &&
      "text" in candidate && candidate.text === lineText &&
      "start" in candidate && typeof candidate.start === "number" && Math.abs(candidate.start - start) <= 0.25 &&
      "id" in candidate && typeof candidate.id === "string",
    );
    if (!line) {
      line = { id: createTranscriptLineId(), text: lineText, start, duration, translations: {} } as unknown as Json;
      lines.push(line);
    }
    if (transcript) {
      const { error: saveError } = await admin.from("transcripts").update({ lines_json: lines as NonNullable<Json> }).eq("id", transcript.id);
      if (saveError) return NextResponse.json({ code: "COLLECTION_SAVE_FAILED" }, { status: 500 });
    } else {
      const { error: insertError } = await admin.from("transcripts").insert({ video_id: videoId, language: sourceLanguage, lines_json: lines as unknown as NonNullable<Json> });
      if (insertError) return NextResponse.json({ code: "COLLECTION_SAVE_FAILED" }, { status: 500 });
    }
    const record = line as Record<string, Json>;
    const lineId = record.id as string;
    savedItems.push({ id: wordCollectionItemId({ video_id: videoId, line_id: lineId }), line_id: lineId, video_id: videoId, video_title: (item.videoTitle as string).trim(), line_text: record.text as string, start_time: record.start as number, end_time: (record.start as number) + (record.duration as number) });
  }
  const refs = savedItems.map((item) => ({ video_id: item.video_id, line_id: item.line_id }));
  const { error: refsError } = await admin.from("word_collections").update({ items_jsonb: refs as unknown as NonNullable<Json> }).eq("id", data.id);
  if (refsError) return NextResponse.json({ code: "COLLECTION_SAVE_FAILED" }, { status: 500 });
  if (wantsPublic) {
    const { error: publishError } = await admin.from("word_collections").update({ is_public: true }).eq("id", data.id);
    if (publishError) return NextResponse.json({ code: "COLLECTION_SAVE_FAILED" }, { status: 500 });
  }

  return NextResponse.json({
    collection: {
      id: data.id,
      title: data.title,
      isPublic: wantsPublic,
      isOwner: true,
      sourceLanguage: data.source_language,
      itemCount: snippets.length,
      favoriteCount: 0,
    },
    items: savedItems,
  }, { status: 201 });
}
