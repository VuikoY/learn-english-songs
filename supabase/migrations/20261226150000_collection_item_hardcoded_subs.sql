alter table public.collection_items
  add column if not exists has_hardcoded_subs boolean not null default false;

-- Preserve the existing video flag for collection items that already reference catalog media.
update public.collection_items as item
set has_hardcoded_subs = song.has_hardcoded_subs
from public.songs as song
where item.song_id = song.id
  and song.has_hardcoded_subs is true;

-- Earlier versions created a user-owned song row just to save this flag for a collection item.
update public.collection_items as item
set has_hardcoded_subs = song.has_hardcoded_subs
from public.songs as song
where item.song_id is null
  and item.video_id = song.youtube_id
  and item.user_id = song.created_by
  and song.has_hardcoded_subs is true;
