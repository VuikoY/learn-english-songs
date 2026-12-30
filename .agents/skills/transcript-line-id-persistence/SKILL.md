---
name: transcript-line-id-persistence
description: Required whenever editing, splitting, merging, replacing, repairing, or migrating transcript lines so collection references keep stable line IDs.
---

# Transcript line ID persistence

Use this skill whenever changing `transcripts.lines_json`, adding or removing transcript lines, editing line text or timing, or migrating collection references.

An `id` inside a transcript line is an application reference key. Word collection references use it as `items_jsonb[].line_id`, so changing or replacing an existing line ID can orphan collection items.

## Required behavior

- Preserve the existing `id` when updating an existing line, including when its text changes.
- Carry the complete existing line object through the UI and API; do not rebuild it with only `text`, `start`, and `duration`.
- Reuse `preserveTranscriptLineIds(value, previousValue)` for transcript replacements that may match old lines by text and timing.
- Reuse `ensureTranscriptLineIds(value)` only for data normalization. It must not replace an ID that is already present and unique.
- Generate a new ID only for genuinely new, inserted, split, duplicated, or repaired lines that have no valid existing ID.
- When splitting one line, preserve the original ID on one resulting line and assign new IDs only to the additional fragments.
- When merging lines, keep the ID of the surviving line and remove or migrate references to the removed line IDs.
- When replacing text or timing, do not use array position alone as an identity rule.
- Never silently change an existing collection reference. If an existing line is removed or no longer has the same ID, update `word_collections.items_jsonb` together with the transcript write or return an explicit orphan-handling error.
- Any migration or repair that creates or changes line IDs must update collection references in the same migration or preserve an explicit old-ID-to-new-ID mapping.
- Keep duplicate IDs out of `lines_json`; generate a replacement ID for every duplicate occurrence except the first valid occurrence.
- Use `createTranscriptLineId()` from `lib/transcriptLines.ts` for new IDs. Do not create separate ID formats or page-local generators.

## Relevant data paths

- Transcript API and save flows:
  - `app/api/transcript/route.ts`
  - `app/api/songs/route.ts`
  - `components/TranscriptTimingEditor.tsx`
- Shared line-ID helpers:
  - `lib/transcriptLines.ts`
  - `lib/types.ts`
- Collection references:
  - `lib/wordCollectionRefs.ts`
  - `app/api/word-collections/**`
- Database migrations:
  - `supabase/migrations/**`

## Before finishing

- Search every write to `lines_json` and verify that it preserves IDs for existing lines.
- Compare old and new line arrays, then identify inserted, removed, split, merged, or replaced lines.
- Search every `items_jsonb` reference update path and verify collection item IDs remain valid after the write.
- Verify that text-only edits keep the original line ID.
- Verify splitting keeps one stable ID and creates IDs only for new fragments.
- Verify migrations and repair scripts do not introduce orphaned collection references.
- Add or update focused tests for text edits, insertion, deletion, splitting, duplicates, and collection-reference remapping.
- Run the smallest relevant typecheck or test suite. Review README impact only if documented transcript or collection behavior changes.
