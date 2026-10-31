CREATE OR REPLACE FUNCTION public.set_handles(p_instagram text, p_goodreads text, p_reado text DEFAULT NULL::text, p_tiktok text DEFAULT NULL::text, p_fable text DEFAULT NULL::text, p_bookie text DEFAULT NULL::text)
 RETURNS TABLE(instagram text, goodreads text, reado text, tiktok text, fable text, bookie text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_instagram  text;
  v_goodreads  text := nullif(btrim(coalesce(p_goodreads, '')), '');
  v_reado      text;
  v_tiktok     text;
  v_fable      text;
  v_bookie     text;
  v_problem text;
begin
  if v_uid is null or not exists (select 1 from public.profiles p where p.id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if nullif(btrim(coalesce(p_instagram, '')), '') is not null then
    v_instagram := public.normalise_instagram(p_instagram);
    if v_instagram is null then
      raise exception 'instagram_invalid' using errcode = 'check_violation';
    end if;
  end if;
  v_problem := public.goodreads_problem(v_goodreads);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = 'check_violation';
  end if;
  if nullif(btrim(coalesce(p_reado, '')), '') is not null then
    v_reado := public.normalise_reado(p_reado);
    if v_reado is null then
      raise exception 'reado_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if nullif(btrim(coalesce(p_tiktok, '')), '') is not null then
    v_tiktok := public.normalise_tiktok(p_tiktok);
    if v_tiktok is null then
      raise exception 'tiktok_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if nullif(btrim(coalesce(p_fable, '')), '') is not null then
    v_fable := public.normalise_fable(p_fable);
    if v_fable is null then
      raise exception 'fable_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if nullif(btrim(coalesce(p_bookie, '')), '') is not null then
    v_bookie := public.normalise_bookie(p_bookie);
    if v_bookie is null then
      raise exception 'bookie_invalid' using errcode = 'check_violation';
    end if;
  end if;

  if v_instagram is null and v_goodreads is null and v_reado is null and v_tiktok is null
     and v_fable is null and v_bookie is null then
    delete from public.profile_handles h where h.profile_id = v_uid;
  else
    insert into public.profile_handles as h (profile_id, instagram, goodreads, reado, tiktok, fable, bookie)
    values (v_uid, v_instagram, v_goodreads, v_reado, v_tiktok, v_fable, v_bookie)
    on conflict (profile_id) do update
      set instagram = excluded.instagram, goodreads = excluded.goodreads, reado = excluded.reado,
          tiktok = excluded.tiktok, fable = excluded.fable, bookie = excluded.bookie, updated_at = now();
  end if;

  instagram := v_instagram;
  goodreads := v_goodreads;
  reado := v_reado;
  tiktok := v_tiktok;
  fable := v_fable;
  bookie := v_bookie;
  return next;
end;
$function$
;
