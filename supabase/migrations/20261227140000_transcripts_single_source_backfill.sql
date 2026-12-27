-- Backfill transcript lines, video status, and collection references into the
-- canonical transcript store. Every transformation is safe to rerun.
begin;

alter table public.transcripts
  add column if not exists broken_at timestamptz,
  add column if not exists has_hardcoded_subs boolean not null default false;

alter table public.word_collections
  add column if not exists items_jsonb jsonb not null default '[]'::jsonb;

-- Preserve status already stored on transcripts while copying catalog status.
update public.transcripts as transcript
set broken_at = coalesce(transcript.broken_at, song.broken_at),
    has_hardcoded_subs = transcript.has_hardcoded_subs or song.has_hardcoded_subs
from public.songs as song
where transcript.song_id = song.id;

-- Give song-owned transcripts a video key when the slot is available, so the
-- collection backfill reuses them instead of creating a second transcript.
update public.transcripts as transcript
set video_id = song.youtube_id,
    language = coalesce(transcript.language, song.language)
from public.songs as song
where transcript.song_id = song.id
  and transcript.video_id is null
  and not exists (
    select 1
    from public.transcripts other_transcript
    where other_transcript.video_id = song.youtube_id
      and other_transcript.language = coalesce(transcript.language, song.language)
      and other_transcript.id <> transcript.id
  );

-- Add one transcript per video and source language represented in collections.
-- A language is required because cached translations are language-specific.
insert into public.transcripts (song_id, video_id, language, lines_json, broken_at, has_hardcoded_subs)
select null, item.video_id, item.source_language, '[]'::jsonb,
       max(item.broken_at), bool_or(item.has_hardcoded_subs)
from public.collection_items as item
where item.video_id is not null
group by item.video_id, item.source_language
on conflict (video_id, language) where video_id is not null and language is not null
do nothing;

-- Bring status from collection snapshots to every matching transcript.
update public.transcripts as transcript
set broken_at = coalesce(transcript.broken_at, status.broken_at),
    has_hardcoded_subs = transcript.has_hardcoded_subs or status.has_hardcoded_subs
from (
  select video_id, source_language, max(broken_at) as broken_at,
         bool_or(has_hardcoded_subs) as has_hardcoded_subs
  from public.collection_items
  where video_id is not null
  group by video_id, source_language
) as status
where transcript.video_id = status.video_id
  and transcript.language = status.source_language;

-- Ensure every existing JSON object has a stable line id. Existing IDs and
-- non-object array elements are retained as-is.
update public.transcripts as transcript
set lines_json = coalesce((
  select jsonb_agg(
    case
      when jsonb_typeof(line.value) = 'object'
       and nullif(line.value ->> 'id', '') is null
        then jsonb_set(line.value, '{id}', to_jsonb('l_' || line.ordinality::text), true)
      else line.value
    end order by line.ordinality
  )
  from jsonb_array_elements(
    case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
  ) with ordinality as line(value, ordinality)
), '[]'::jsonb)
where jsonb_typeof(transcript.lines_json) = 'array';

-- Merge collection phrases into transcripts, preserving existing IDs and
-- translations. For a repeated phrase, all items resolve to its first line.
do $$
declare
  item record;
  transcript_row public.transcripts%rowtype;
  lines_value jsonb;
  line_value jsonb;
  line_index integer;
  found_index integer;
  stable_id text;
  current_start numeric;
  current_duration numeric;
begin
  for item in
    select distinct on (ci.video_id, ci.source_language, btrim(ci.line_text))
      ci.video_id, ci.source_language, btrim(ci.line_text) as line_text,
      ci.start_time, ci.end_time - ci.start_time as duration
    from public.collection_items ci
    where ci.video_id is not null and nullif(btrim(ci.line_text), '') is not null
    order by ci.video_id, ci.source_language, btrim(ci.line_text), ci.created_at, ci.id
  loop
    select * into transcript_row
    from public.transcripts t
    where t.video_id = item.video_id and t.language = item.source_language
    order by t.created_at nulls first, t.id
    limit 1
    for update;

    if not found then
      continue;
    end if;

    lines_value := case when jsonb_typeof(transcript_row.lines_json) = 'array'
                        then transcript_row.lines_json else '[]'::jsonb end;
    found_index := null;

    for line_index in 0..jsonb_array_length(lines_value) - 1 loop
      line_value := lines_value -> line_index;
      if jsonb_typeof(line_value) = 'object'
         and btrim(coalesce(line_value ->> 'text', '')) = item.line_text then
        found_index := line_index;
        exit;
      end if;
    end loop;

    if found_index is null then
      stable_id := 'l_' || substr(md5(item.video_id || '|' || item.source_language || '|' || item.line_text), 1, 20);
      -- Avoid a collision with any pre-existing line ID in this transcript.
      if exists (select 1 from jsonb_array_elements(lines_value) l where l ->> 'id' = stable_id) then
        stable_id := stable_id || '_' || substr(md5(transcript_row.id::text || item.line_text), 1, 8);
      end if;
      lines_value := lines_value || jsonb_build_array(jsonb_build_object(
        'id', stable_id,
        'text', item.line_text,
        'start', item.start_time,
        'duration', item.duration,
        'translations', '{}'::jsonb
      ));
    else
      line_value := lines_value -> found_index;
      current_start := case when (line_value ->> 'start') ~ '^-?[0-9]+([.][0-9]+)?$'
                            then (line_value ->> 'start')::numeric else 0 end;
      current_duration := case when (line_value ->> 'duration') ~ '^-?[0-9]+([.][0-9]+)?$'
                               then (line_value ->> 'duration')::numeric else 0 end;
      if current_start = 0 or current_duration = 0 then
        line_value := jsonb_set(line_value, '{start}', to_jsonb(case when current_start = 0 then item.start_time else current_start end), true);
        line_value := jsonb_set(line_value, '{duration}', to_jsonb(case when current_duration = 0 then item.duration else current_duration end), true);
        lines_value := jsonb_set(lines_value, array[found_index::text], line_value, false);
      end if;
    end if;

    update public.transcripts
    set lines_json = lines_value
    where id = transcript_row.id;
  end loop;
end;
$$;

-- Store an ordered array of transcript references for each collection item.
update public.word_collections as collection
set items_jsonb = coalesce((
  select jsonb_agg(jsonb_build_object('video_id', item.video_id, 'line_id', line.value ->> 'id') order by item.created_at, item.id)
  from public.collection_items as item
  join public.transcripts as transcript
    on transcript.video_id = item.video_id and transcript.language = item.source_language
  cross join lateral (
    select candidate.value
    from jsonb_array_elements(
      case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
    ) with ordinality as candidate(value, ordinality)
    where jsonb_typeof(candidate.value) = 'object'
      and btrim(coalesce(candidate.value ->> 'text', '')) = btrim(item.line_text)
    order by candidate.ordinality
    limit 1
  ) as line
  where item.collection_id = collection.id and item.video_id is not null
), '[]'::jsonb);

-- Verification queries: duplicate transcript keys, row counts, item coverage,
-- and status values that could not be copied from legacy tables.
select video_id, language, count(*)
from public.transcripts
group by video_id, language
having count(*) > 1;

select
  (select count(*) from public.transcripts) as transcript_rows,
  (select count(*) from public.collection_items) as collection_item_rows,
  (select coalesce(sum(jsonb_array_length(items_jsonb)), 0) from public.word_collections) as migrated_collection_references;

select
  count(*) filter (where item.video_id is not null and item_ref.line_id is not null) as collection_items_migrated,
  count(*) filter (where item.video_id is not null and item_ref.line_id is null) as collection_items_unmatched
from public.collection_items item
left join lateral (
  select ref.value ->> 'line_id' as line_id
  from public.word_collections collection
  cross join lateral jsonb_array_elements(collection.items_jsonb) ref(value)
  where collection.id = item.collection_id
    and ref.value ->> 'video_id' = item.video_id
    and exists (
      select 1
      from public.transcripts transcript
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
      ) as transcript_line(value)
      where transcript.video_id = item.video_id
        and transcript.language = item.source_language
        and transcript_line.value ->> 'id' = ref.value ->> 'line_id'
        and btrim(coalesce(transcript_line.value ->> 'text', '')) = btrim(item.line_text)
    )
  limit 1
) item_ref on true;

select
  'songs.broken_at' as status_source,
  count(*) filter (where song.broken_at is not null and transcript.broken_at is null) as missing_in_transcripts,
  'songs.has_hardcoded_subs' as boolean_source,
  count(*) filter (where song.has_hardcoded_subs and not transcript.has_hardcoded_subs) as missing_in_transcripts_true
from public.songs song
join public.transcripts transcript on transcript.song_id = song.id
union all
select
  'collection_items.broken_at',
  count(*) filter (where item.broken_at is not null and transcript.broken_at is null),
  'collection_items.has_hardcoded_subs',
  count(*) filter (where item.has_hardcoded_subs and not transcript.has_hardcoded_subs)
from public.collection_items item
join public.transcripts transcript
  on transcript.video_id = item.video_id and transcript.language = item.source_language;

notify pgrst, 'reload schema';
commit;
