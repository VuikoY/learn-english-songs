import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isLanguage } from "@/types/game";
import { createTranscriptLineId, ensureTranscriptLineIds, transcriptLineIndex } from "@/lib/transcriptLines";
import { parseWordCollectionItemId, parseWordCollectionRefs, wordCollectionItemId } from "@/lib/wordCollectionRefs";
import type { Json } from "@/types/supabase";

type Context = { params: Promise<{ collectionId: string }> };
type Line = Record<string, unknown> & { id: string; text: string; start: number; duration: number; translations: Record<string, unknown> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const VIDEO = /^[\w-]{11}$/u;
const json = (code: string, status = 400) => NextResponse.json({ code }, { status });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const linesOf = (v: unknown): Line[] => Array.isArray(v) ? v.filter((x): x is Line => isObj(x) && typeof x.id === "string" && typeof x.text === "string" && typeof x.start === "number" && typeof x.duration === "number").map((x) => ({ ...x, translations: isObj(x.translations) ? x.translations : {} })) : [];

async function owned(collectionId: string) {
  const db = await createSupabaseServerClient();
  if (!db) return { response: json("SERVICE_UNAVAILABLE", 503) } as const;
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user || user.is_anonymous) return { response: json("AUTH_REQUIRED", 401) } as const;
  if (!UUID.test(collectionId)) return { response: json("INVALID_COLLECTION") } as const;
  const { data: collection, error: loadError } = await db.from("word_collections").select("id,user_id,source_language,is_public,items_jsonb").eq("id", collectionId).eq("user_id", user.id).maybeSingle();
  if (loadError || !collection) return { response: json(loadError ? "ITEM_UPDATE_FAILED" : "COLLECTION_NOT_FOUND", loadError ? 500 : 404) } as const;
  const admin = createSupabaseAdminClient();
  if (!admin) return { response: json("SERVICE_UNAVAILABLE", 503) } as const;
  return { db, admin, user, collection, refs: parseWordCollectionRefs(collection.items_jsonb) } as const;
}

export async function GET(_request: Request, { params }: Context) {
  const { collectionId } = await params;
  const db = await createSupabaseServerClient();
  if (!db) return json("SERVICE_UNAVAILABLE", 503);
  const { data: { user } } = await db.auth.getUser();
  if (!UUID.test(collectionId)) return json("INVALID_COLLECTION");
  const { data: collection, error } = await db.from("word_collections").select("id,title,source_language,items_jsonb,is_public,user_id").eq("id", collectionId).maybeSingle();
  if (error || !collection || (!collection.is_public && collection.user_id !== user?.id)) return json(error ? "COLLECTIONS_FAILED" : "COLLECTION_NOT_FOUND", error ? 500 : 404);
  const admin = createSupabaseAdminClient();
  if (!admin) return json("SERVICE_UNAVAILABLE", 503);
  const refs = parseWordCollectionRefs(collection.items_jsonb);
  const ids = [...new Set(refs.map((ref) => ref.video_id))];
  const { data: transcripts, error: transcriptError } = ids.length ? await admin.from("transcripts").select("video_id,language,lines_json,broken_at,has_hardcoded_subs").in("video_id", ids).eq("language", collection.source_language) : { data: [], error: null };
  if (transcriptError) {
    console.error("[api/word-collections] Could not load collection transcripts", { code: transcriptError.code });
    return json("COLLECTIONS_FAILED", 500);
  }
  const { data: songs, error: songsError } = ids.length ? await db.from("songs").select("id,youtube_id,title,created_by").in("youtube_id", ids) : { data: [], error: null };
  if (songsError) {
    console.error("[api/word-collections] Could not load collection media metadata", { code: songsError.code });
    return json("COLLECTIONS_FAILED", 500);
  }
  const items = refs.flatMap((ref, index) => {
    const transcript = (transcripts ?? []).find((row) => row.video_id === ref.video_id);
    const transcriptLines = linesOf(transcript?.lines_json);
    const sourceLineIndex = transcriptLines.findIndex((candidate) => candidate.id === ref.line_id);
    const line = sourceLineIndex < 0 ? undefined : transcriptLines[sourceLineIndex];
    const song = (songs ?? []).find((row) => row.youtube_id === ref.video_id);
    return transcript && line ? [{ id: wordCollectionItemId(ref), line_id: line.id, video_id: ref.video_id, source_line_index: sourceLineIndex, song_id: song?.id ?? null, video_title: song?.title ?? ref.video_id, created_by: song?.created_by ?? null, line_text: line.text, start_time: line.start, end_time: line.start + line.duration, translations: line.translations, broken_at: transcript.broken_at, has_hardcoded_subs: transcript.has_hardcoded_subs, lines_json: collection.user_id === user?.id ? transcript.lines_json : [line], order: index }] : [];
  });
  return NextResponse.json({ items, sourceLanguage: collection.source_language, isOwner: collection.user_id === user?.id }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: Context) {
  const { collectionId } = await params;
  const state = await owned(collectionId);
  if ("response" in state) return state.response;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const videoId = typeof body?.videoId === "string" ? body.videoId : "";
  const text = typeof body?.lineText === "string" ? body.lineText.trim() : "";
  const start = body?.startTime; const end = body?.endTime;
  if (!VIDEO.test(videoId) || !text || text.length > 2000 || typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return json("INVALID_ITEM");
  const { data: transcript, error } = await state.admin.from("transcripts").select("id,lines_json").eq("video_id", videoId).eq("language", state.collection.source_language).maybeSingle();
  if (error) {
    console.error("[api/word-collections] Could not load transcript before adding phrase", { code: error.code });
    return json("ITEM_SAVE_FAILED", 500);
  }
  const lines = ensureTranscriptLineIds(transcript?.lines_json);
  let line = linesOf(lines).find((candidate) =>
    candidate.text.trim() === text && Math.abs(candidate.start - start) <= 0.25,
  );
  if (!line) {
    line = { id: createTranscriptLineId(), text, start: Number(start.toFixed(1)), duration: Math.max(0.1, Number((end - start).toFixed(1))), translations: {} };
    lines.push(line as unknown as Json);
  }
  const ref = { video_id: videoId, line_id: line.id };
  if (body?.allowDuplicate !== true && state.refs.some((candidate) => candidate.video_id === ref.video_id && candidate.line_id === ref.line_id)) {
    return NextResponse.json({ id: wordCollectionItemId(ref) });
  }
  if (transcript) {
    const { error: saveError } = await state.admin.from("transcripts").update({ lines_json: lines as NonNullable<Json> }).eq("id", transcript.id);
    if (saveError) {
      console.error("[api/word-collections] Could not save transcript phrase", { code: saveError.code });
      return json("ITEM_SAVE_FAILED", 500);
    }
  } else {
    const { error: insertError } = await state.admin.from("transcripts").insert({ video_id: videoId, language: state.collection.source_language, lines_json: lines as NonNullable<Json> });
    if (insertError) {
      console.error("[api/word-collections] Could not create transcript for phrase", { code: insertError.code });
      return json("ITEM_SAVE_FAILED", 500);
    }
  }
  const refs = [...state.refs, ref];
  const { error: updateError } = await state.admin.from("word_collections").update({ items_jsonb: refs as unknown as NonNullable<Json> }).eq("id", collectionId).eq("user_id", state.user.id);
  if (updateError) {
    console.error("[api/word-collections] Could not add transcript reference", { code: updateError.code });
    return json("ITEM_SAVE_FAILED", 500);
  }
  return NextResponse.json({ id: wordCollectionItemId(ref) }, { status: 201 });
}

export async function PATCH(request: Request, { params }: Context) {
  const { collectionId } = await params;
  const state = await owned(collectionId);
  if ("response" in state) return state.response;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const itemId = parseWordCollectionItemId(body?.itemId);
  const ref = itemId && state.refs.find((item) => item.video_id === itemId.video_id && item.line_id === itemId.line_id);
  if (!ref) return json("ITEM_NOT_FOUND", 404);
  const { data: transcript, error } = await state.admin.from("transcripts").select("id,lines_json").eq("video_id", ref.video_id).eq("language", state.collection.source_language).maybeSingle();
  if (error || !transcript) {
    if (error) console.error("[api/word-collections] Could not load transcript for phrase update", { code: error.code });
    return json("ITEM_UPDATE_FAILED", 500);
  }
  const lines = ensureTranscriptLineIds(transcript.lines_json);
  const index = transcriptLineIndex(lines, ref.line_id);
  if (index < 0) return json("ITEM_NOT_FOUND", 404);
  if (typeof body?.translation === "string" && typeof body.targetLang === "string") {
    if (!isLanguage(body.targetLang) || !body.translation.trim() || body.translation.length > 2000) return json("INVALID_ITEM");
    const current = lines[index];
    if (!isObj(current)) return json("ITEM_NOT_FOUND", 404);
    const translations = isObj(current.translations) ? current.translations : {};
    lines[index] = { ...current, translations: { ...translations, [body.targetLang]: body.translation.trim() } };
  } else {
    const text = typeof body?.lineText === "string" ? body.lineText.trim() : ""; const start = body?.startTime; const end = body?.endTime;
    if (!text || text.length > 2000 || typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end - start > 600) return json("INVALID_ITEM");
    const current = lines[index];
    if (!isObj(current)) return json("ITEM_NOT_FOUND", 404);
    lines[index] = { ...current, text, start, duration: end - start } as Json;
  }
  const { error: saveError } = await state.admin.from("transcripts").update({ lines_json: lines as NonNullable<Json> }).eq("id", transcript.id);
  if (saveError) console.error("[api/word-collections] Could not save phrase update", { code: saveError.code });
  const savedLine = lines[index];
  if (saveError || !isObj(savedLine) || typeof savedLine.start !== "number" || typeof savedLine.duration !== "number") {
    return json("ITEM_UPDATE_FAILED", 500);
  }
  return NextResponse.json({ updated: true, start: savedLine.start, end: savedLine.start + savedLine.duration });
}

export async function DELETE(request: Request, { params }: Context) {
  const { collectionId } = await params;
  const state = await owned(collectionId);
  if ("response" in state) return state.response;
  const body = await request.json().catch(() => null) as { itemId?: unknown } | null;
  const itemId = parseWordCollectionItemId(body?.itemId);
  if (!itemId) return json("INVALID_ITEM");
  const refs = state.refs.filter((ref) => ref.video_id !== itemId.video_id || ref.line_id !== itemId.line_id);
  if (refs.length === state.refs.length) return json("ITEM_NOT_FOUND", 404);
  if (state.collection.is_public && refs.length < 3) return json("PUBLIC_COLLECTION_REQUIRES_THREE_ITEMS", 409);
  const { error } = await state.admin.from("word_collections").update({ items_jsonb: refs as unknown as NonNullable<Json> }).eq("id", collectionId).eq("user_id", state.user.id);
  if (error) console.error("[api/word-collections] Could not remove collection reference", { code: error.code });
  return error ? json("ITEM_DELETE_FAILED", 500) : NextResponse.json({ deleted: true });
}
