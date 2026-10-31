CREATE OR REPLACE FUNCTION public.feed_comment_remove(p_id uuid, p_forget boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_row public.feed_comments;
begin
  select * into v_row from public.feed_comments where id = p_id for update;
  if not found then
    return;
  end if;
  if exists (select 1 from public.feed_comments x where x.parent_id = p_id) then
    update public.feed_comments
       set deleted_at = coalesce(deleted_at, now()),
           body = null,
           media_url = null,
           media_width = null,
           media_height = null,
           author_id = case when p_forget then null else author_id end
     where id = p_id;
  else
    delete from public.feed_comments where id = p_id;
    if v_row.parent_id is not null then
      delete from public.feed_comments pc
       where pc.id = v_row.parent_id and pc.deleted_at is not null
         and not exists (select 1 from public.feed_comments x where x.parent_id = pc.id);
    end if;
  end if;
end;
$function$
;
