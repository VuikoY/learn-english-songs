begin;

-- Repair missing or duplicate line IDs without changing the first occurrence
-- of an ID, which keeps existing collection references stable.
do $$
declare
  transcript_row record;
  line_value jsonb;
  lines_value jsonb;
  line_index integer;
  line_id text;
  seen_ids text[];
begin
  for transcript_row in
    select id, lines_json
    from public.transcripts
    where jsonb_typeof(lines_json) = 'array'
    for update
  loop
    lines_value := transcript_row.lines_json;
    seen_ids := array[]::text[];

    if jsonb_array_length(lines_value) > 0 then
      for line_index in 0..jsonb_array_length(lines_value) - 1 loop
        line_value := lines_value -> line_index;
        if jsonb_typeof(line_value) <> 'object' then
          continue;
        end if;

        line_id := nullif(btrim(line_value ->> 'id'), '');
        if line_id is null or line_id = any(seen_ids) then
          line_id := 'l_' || replace(gen_random_uuid()::text, '-', '');
          line_value := jsonb_set(line_value, '{id}', to_jsonb(line_id), true);
          lines_value := jsonb_set(lines_value, array[line_index::text], line_value, false);
        end if;
        seen_ids := array_append(seen_ids, line_id);
      end loop;
    end if;

    if lines_value is distinct from transcript_row.lines_json then
      update public.transcripts set lines_json = lines_value where id = transcript_row.id;
    end if;
  end loop;
end;
$$;

create or replace function public.enforce_public_collection_minimum()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.is_public and (
    case
      when jsonb_typeof(new.items_jsonb) = 'array' then jsonb_array_length(new.items_jsonb)
      else 0
    end
  ) < 3 then
    raise exception 'PUBLIC_COLLECTION_REQUIRES_THREE_ITEMS' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists word_collections_public_minimum on public.word_collections;
create trigger word_collections_public_minimum
  before update of is_public, items_jsonb on public.word_collections
  for each row execute function public.enforce_public_collection_minimum();

drop trigger if exists word_collections_public_minimum_insert on public.word_collections;
create trigger word_collections_public_minimum_insert
  before insert on public.word_collections
  for each row execute function public.enforce_public_collection_minimum();

drop trigger if exists collection_items_public_minimum on public.collection_items;

drop function if exists public.get_random_phrase_mix_line(text, boolean, boolean, text, text);
create function public.get_random_phrase_mix_line(
  p_language text,
  p_favorite_media boolean,
  p_favorite_collections boolean,
  p_excluded_video_id text default null,
  p_source_type text default null
)
returns table (
  song_id uuid,
  collection_item_id text,
  youtube_id text,
  title text,
  artist text,
  line_index integer,
  line_text text,
  start_time numeric,
  duration numeric,
  source_type text,
  source_title text,
  source_slug text,
  is_public boolean
)
language sql
volatile
security invoker
set search_path = public
as $$
  with media_lines as (
    select
      song.id as song_id,
      null::text as collection_item_id,
      song.youtube_id,
      song.title,
      song.artist,
      'media'::text as source_type,
      (coalesce(song.artist || ' - ', '') || song.title) as source_title,
      song.youtube_id as source_slug,
      song.is_public,
      (subtitle.ordinality - 1)::integer as line_index,
      btrim(subtitle.value ->> 'text') as line_text,
      case when (subtitle.value ->> 'start') ~ '^[0-9]+([.][0-9]+)?$'
        then (subtitle.value ->> 'start')::numeric else 0::numeric end as start_time,
      case when (subtitle.value ->> 'duration') ~ '^[0-9]+([.][0-9]+)?$'
        then (subtitle.value ->> 'duration')::numeric else 0::numeric end as duration
    from public.songs song
    join public.transcripts transcript
      on transcript.song_id = song.id and transcript.language = p_language
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
    ) with ordinality as subtitle(value, ordinality)
    where song.language = p_language
      and transcript.broken_at is null
      and (p_source_type is null or p_source_type = 'media')
      and (p_excluded_video_id is null or song.youtube_id <> p_excluded_video_id)
      and (
        (not p_favorite_media and not p_favorite_collections)
        or (
          p_favorite_media
          and exists (
            select 1 from public.user_favorites favorite
            where favorite.song_id = song.id and favorite.user_id = (select auth.uid())
          )
        )
      )
      and jsonb_typeof(subtitle.value -> 'text') = 'string'
      and (
        select count(*)
        from regexp_split_to_table(btrim(subtitle.value ->> 'text'), '\s+') as parts(word)
        where regexp_replace(parts.word, '^[^[:alpha:]]+', '') <> ''
      ) >= 3
  ),
  collection_lines as (
    select
      song.id as song_id,
      reference.value ->> 'line_id' as collection_item_id,
      reference.value ->> 'video_id' as youtube_id,
      coalesce(song.title, reference.value ->> 'video_id') as title,
      song.artist,
      'collection'::text as source_type,
      collection.title as source_title,
      collection.id::text as source_slug,
      collection.is_public,
      (subtitle.ordinality - 1)::integer as line_index,
      btrim(subtitle.value ->> 'text') as line_text,
      case when (subtitle.value ->> 'start') ~ '^[0-9]+([.][0-9]+)?$'
        then (subtitle.value ->> 'start')::numeric else 0::numeric end as start_time,
      case when (subtitle.value ->> 'duration') ~ '^[0-9]+([.][0-9]+)?$'
        then (subtitle.value ->> 'duration')::numeric else 0::numeric end as duration
    from public.word_collections collection
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(collection.items_jsonb) = 'array' then collection.items_jsonb else '[]'::jsonb end
    ) as reference(value)
    join public.transcripts transcript
      on transcript.video_id = reference.value ->> 'video_id'
      and transcript.language = collection.source_language
      and transcript.broken_at is null
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
    ) with ordinality as subtitle(value, ordinality)
    left join public.songs song on song.youtube_id = reference.value ->> 'video_id'
    where collection.source_language = p_language
      and subtitle.value ->> 'id' = reference.value ->> 'line_id'
      and (p_source_type is null or p_source_type = 'collection')
      and (p_excluded_video_id is null or reference.value ->> 'video_id' <> p_excluded_video_id)
      and (
        (
          not p_favorite_media and not p_favorite_collections
          and (collection.is_public or collection.user_id = (select auth.uid()))
        )
        or (
          p_favorite_collections
          and exists (
            select 1 from public.user_favorite_collections favorite
            where favorite.collection_id = collection.id and favorite.user_id = (select auth.uid())
          )
        )
      )
      and jsonb_typeof(subtitle.value -> 'text') = 'string'
      and (
        select count(*)
        from regexp_split_to_table(btrim(subtitle.value ->> 'text'), '\s+') as parts(word)
        where regexp_replace(parts.word, '^[^[:alpha:]]+', '') <> ''
      ) >= 3
  ),
  eligible as (
    select * from media_lines
    union all
    select * from collection_lines
  ),
  deduplicated as (
    select *, row_number() over (partition by lower(line_text) order by random()) as duplicate_rank
    from eligible
  )
  select
    selected.song_id,
    selected.collection_item_id,
    selected.youtube_id,
    selected.title,
    selected.artist,
    selected.line_index,
    selected.line_text,
    selected.start_time,
    selected.duration,
    selected.source_type,
    selected.source_title,
    selected.source_slug,
    selected.is_public
  from deduplicated selected
  where selected.duplicate_rank = 1
  order by random()
  limit 1
$$;

revoke all on function public.get_random_phrase_mix_line(text, boolean, boolean, text, text) from public;
grant execute on function public.get_random_phrase_mix_line(text, boolean, boolean, text, text) to anon, authenticated;

create or replace function public.get_public_word_collections(
  p_language text default null,
  p_search text default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  title text,
  is_public boolean,
  source_language text,
  item_count bigint,
  favorite_count bigint,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with public_collections as (
    select
      collection.id,
      collection.title,
      collection.is_public,
      collection.source_language,
      (
        select count(*)
        from jsonb_array_elements(
          case when jsonb_typeof(collection.items_jsonb) = 'array' then collection.items_jsonb else '[]'::jsonb end
        ) as reference(value)
        join public.transcripts transcript
          on transcript.video_id = reference.value ->> 'video_id'
          and transcript.language = collection.source_language
          and transcript.broken_at is null
        where exists (
          select 1
          from jsonb_array_elements(
            case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
          ) as subtitle(value)
          where subtitle.value ->> 'id' = reference.value ->> 'line_id'
        )
      ) as item_count,
      (select count(*) from public.user_favorite_collections favorite where favorite.collection_id = collection.id) as favorite_count,
      collection.created_at
    from public.word_collections collection
    where collection.is_public = true
      and (p_language is null or collection.source_language = p_language)
      and (
        p_search is null
        or collection.title ilike '%' || replace(replace(replace(p_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%' escape E'\\'
        or exists (
          select 1
          from jsonb_array_elements(
            case when jsonb_typeof(collection.items_jsonb) = 'array' then collection.items_jsonb else '[]'::jsonb end
          ) as reference(value)
          join public.transcripts transcript
            on transcript.video_id = reference.value ->> 'video_id'
            and transcript.language = collection.source_language
            and transcript.broken_at is null
          cross join lateral jsonb_array_elements(
            case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
          ) as subtitle(value)
          where subtitle.value ->> 'id' = reference.value ->> 'line_id'
            and coalesce(subtitle.value ->> 'text', '') ilike '%' || replace(replace(replace(p_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%' escape E'\\'
        )
      )
  )
  select
    public_collections.id,
    public_collections.title,
    public_collections.is_public,
    public_collections.source_language,
    public_collections.item_count,
    public_collections.favorite_count,
    public_collections.created_at
  from public_collections
  order by public_collections.favorite_count desc, public_collections.created_at desc
  limit greatest(1, least(coalesce(p_limit, 100), 1000))
$$;

revoke all on function public.get_public_word_collections(text, text, integer) from public;
grant execute on function public.get_public_word_collections(text, text, integer) to anon, authenticated;

create or replace function public.search_song_content(
  search_query text,
  source_language text,
  result_limit integer default 6
)
returns table (
  result_kind text,
  song_id uuid,
  youtube_id text,
  title text,
  artist text,
  thumbnail_url text,
  line_text text,
  context text,
  line_index integer,
  start_time numeric,
  end_time numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select
      '%' || replace(replace(replace(search_query, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%' as pattern,
      greatest(1, least(coalesce(result_limit, 6), 10)) as row_limit
  ),
  matching_songs as (
    select song.id, song.youtube_id, song.title, song.artist, song.thumbnail_url
    from public.songs song
    cross join params
    where song.language = source_language
      and not exists (
        select 1 from public.transcripts transcript
        where transcript.video_id = song.youtube_id
          and transcript.language = source_language
          and transcript.broken_at is not null
      )
      and (song.title ilike params.pattern escape E'\\' or coalesce(song.artist, '') ilike params.pattern escape E'\\')
    order by song.title
    limit (select row_limit from params)
  ),
  song_lines as (
    select
      song.id as song_id,
      song.youtube_id,
      song.title,
      song.artist,
      song.thumbnail_url,
      line.value ->> 'text' as line_text,
      (line.ordinality - 1)::integer as line_index,
      case when (line.value ->> 'start') ~ '^[0-9]+([.][0-9]+)?$'
        then (line.value ->> 'start')::numeric else 0::numeric end as start_time,
      case
        when (line.value ->> 'start') ~ '^[0-9]+([.][0-9]+)?$'
          and (line.value ->> 'duration') ~ '^[0-9]+([.][0-9]+)?$'
          then (line.value ->> 'start')::numeric + greatest((line.value ->> 'duration')::numeric, 0.2)
        when (line.value ->> 'start') ~ '^[0-9]+([.][0-9]+)?$'
          then (line.value ->> 'start')::numeric + 3
        else 3::numeric
      end as end_time
    from public.songs song
    join public.transcripts transcript
      on transcript.song_id = song.id and transcript.language = source_language
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
    ) with ordinality as line(value, ordinality)
    where song.language = source_language
      and transcript.broken_at is null
      and jsonb_typeof(line.value) = 'object'
      and coalesce(line.value ->> 'text', '') <> ''
  ),
  matching_lines as (
    select song_lines.*
    from song_lines
    cross join params
    where song_lines.line_text ilike params.pattern escape E'\\'
    order by song_lines.title, song_lines.line_index
    limit (select row_limit from params)
  ),
  line_results as (
    select
      'line'::text as result_kind,
      line.song_id,
      line.youtube_id,
      line.title,
      line.artist,
      line.thumbnail_url,
      line.line_text,
      coalesce((
        select string_agg(nearby.line_text, ' ' order by nearby.line_index)
        from song_lines nearby
        where nearby.song_id = line.song_id
          and nearby.line_index between greatest(0, line.line_index - 1) and line.line_index + 1
      ), line.line_text) as context,
      line.line_index,
      line.start_time,
      line.end_time
    from matching_lines line
  ),
  song_results as (
    select
      'song'::text as result_kind,
      song.id as song_id,
      song.youtube_id,
      song.title,
      song.artist,
      song.thumbnail_url,
      null::text as line_text,
      null::text as context,
      null::integer as line_index,
      null::numeric as start_time,
      null::numeric as end_time
    from matching_songs song
  )
  select * from song_results
  union all
  select * from line_results
$$;

notify pgrst, 'reload schema';
commit;
