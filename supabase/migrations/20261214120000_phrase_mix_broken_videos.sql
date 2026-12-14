alter table public.songs
  add column if not exists broken_at timestamptz;

alter table public.collection_items
  add column if not exists broken_at timestamptz;

create or replace function public.report_broken_phrase_mix_video(p_video_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_songs integer;
  updated_items integer;
begin
  if p_video_id is null or p_video_id !~ '^[A-Za-z0-9_-]{11}$' then
    raise exception 'Invalid YouTube video ID';
  end if;

  update public.songs
  set broken_at = coalesce(broken_at, now())
  where youtube_id = p_video_id;
  get diagnostics updated_songs = row_count;

  update public.collection_items
  set broken_at = coalesce(broken_at, now())
  where video_id = p_video_id
    or song_id in (
      select id
      from public.songs
      where youtube_id = p_video_id
    );
  get diagnostics updated_items = row_count;

  return updated_songs + updated_items;
end;
$$;

revoke all on function public.report_broken_phrase_mix_video(text) from public;
grant execute on function public.report_broken_phrase_mix_video(text) to anon, authenticated;

create or replace function public.get_random_phrase_mix_line(
  p_language text,
  p_favorite_media boolean,
  p_favorite_collections boolean,
  p_excluded_video_id text default null,
  p_source_type text default null
)
returns table (
  song_id uuid,
  collection_item_id uuid,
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
      null::uuid as collection_item_id,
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
    join public.transcripts transcript on transcript.song_id = song.id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json else '[]'::jsonb end
    ) with ordinality as subtitle(value, ordinality)
    where song.language = p_language
      and song.broken_at is null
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
      item.song_id,
      item.id as collection_item_id,
      item.video_id as youtube_id,
      item.video_title as title,
      null::text as artist,
      'collection'::text as source_type,
      collection.title as source_title,
      collection.id::text as source_slug,
      collection.is_public,
      null::integer as line_index,
      btrim(item.line_text) as line_text,
      item.start_time,
      item.end_time - item.start_time as duration
    from public.collection_items item
    join public.word_collections collection on collection.id = item.collection_id
    where collection.source_language = p_language
      and item.source_language = p_language
      and item.broken_at is null
      and not exists (
        select 1
        from public.songs broken_song
        where broken_song.broken_at is not null
          and (
            broken_song.id = item.song_id
            or broken_song.youtube_id = item.video_id
          )
      )
      and (p_source_type is null or p_source_type = 'collection')
      and (p_excluded_video_id is null or coalesce(item.video_id, (select youtube_id from public.songs where id = item.song_id)) <> p_excluded_video_id)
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
      and (
        select count(*)
        from regexp_split_to_table(btrim(item.line_text), '\s+') as parts(word)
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
        from public.collection_items item
        where item.collection_id = collection.id
          and item.broken_at is null
          and not exists (
            select 1
            from public.songs broken_song
            where broken_song.broken_at is not null
              and (
                broken_song.id = item.song_id
                or broken_song.youtube_id = item.video_id
              )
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
          from public.collection_items item
          where item.collection_id = collection.id
            and item.source_language = collection.source_language
            and item.broken_at is null
            and not exists (
              select 1
              from public.songs broken_song
              where broken_song.broken_at is not null
                and (
                  broken_song.id = item.song_id
                  or broken_song.youtube_id = item.video_id
                )
            )
            and item.line_text ilike '%' || replace(replace(replace(p_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%' escape E'\\'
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
    select s.id, s.youtube_id, s.title, s.artist, s.thumbnail_url
    from public.songs s
    cross join params p
    where s.language = source_language
      and s.broken_at is null
      and (s.title ilike p.pattern escape E'\\' or coalesce(s.artist, '') ilike p.pattern escape E'\\')
    order by s.title
    limit (select row_limit from params)
  ),
  song_lines as (
    select
      s.id as song_id,
      s.youtube_id,
      s.title,
      s.artist,
      s.thumbnail_url,
      line.value ->> 'text' as line_text,
      (line.ordinality - 1)::integer as line_index,
      case
        when (line.value ->> 'start') ~ '^[0-9]+([.][0-9]+)?$'
          then (line.value ->> 'start')::numeric
        else 0::numeric
      end as start_time,
      case
        when (line.value ->> 'start') ~ '^[0-9]+([.][0-9]+)?$'
          and (line.value ->> 'duration') ~ '^[0-9]+([.][0-9]+)?$'
          then (line.value ->> 'start')::numeric + greatest((line.value ->> 'duration')::numeric, 0.2)
        when (line.value ->> 'start') ~ '^[0-9]+([.][0-9]+)?$'
          then (line.value ->> 'start')::numeric + 3
        else 3::numeric
      end as end_time
    from public.songs s
    join public.transcripts t on t.song_id = s.id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(t.lines_json) = 'array' then t.lines_json else '[]'::jsonb end
    ) with ordinality as line(value, ordinality)
    where s.language = source_language
      and s.broken_at is null
      and jsonb_typeof(line.value) = 'object'
      and coalesce(line.value ->> 'text', '') <> ''
  ),
  matching_lines as (
    select l.*
    from song_lines l
    cross join params p
    where l.line_text ilike p.pattern escape E'\\'
    order by l.title, l.line_index
    limit (select row_limit from params)
  ),
  line_results as (
    select
      'line'::text as result_kind,
      l.song_id,
      l.youtube_id,
      l.title,
      l.artist,
      l.thumbnail_url,
      l.line_text,
      coalesce((
        select string_agg(nearby.line_text, ' ' order by nearby.line_index)
        from song_lines nearby
        where nearby.song_id = l.song_id
          and nearby.line_index between greatest(0, l.line_index - 1) and l.line_index + 1
      ), l.line_text) as context,
      l.line_index,
      l.start_time,
      l.end_time
    from matching_lines l
  ),
  song_results as (
    select
      'song'::text as result_kind,
      s.id as song_id,
      s.youtube_id,
      s.title,
      s.artist,
      s.thumbnail_url,
      null::text as line_text,
      null::text as context,
      null::integer as line_index,
      null::numeric as start_time,
      null::numeric as end_time
    from matching_songs s
  )
  select * from song_results
  union all
  select * from line_results
$$;

revoke all on function public.search_song_content(text, text, integer) from public;
grant execute on function public.search_song_content(text, text, integer) to anon, authenticated;

notify pgrst, 'reload schema';
