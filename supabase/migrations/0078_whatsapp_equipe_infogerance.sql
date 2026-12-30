-- Coordonnées de toute l'équipe ayant accès à l'infogérance (WhatsApp à chaque nouveau ticket ou message client)
create or replace function public.infra_team_contacts(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if not public._srv_ok(p_token) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'name', a.full_name, 'phone', a.phone))
    from public.admins a
   where a.active and exists (select 1 from unnest(public._eff_perms(a.user_id)) h where h = '*' or h = 'infogerance' or starts_with(h, 'infogerance.') or h = 'infogerance_admin')), '[]'::jsonb);
end $$;
revoke execute on function public.infra_team_contacts(text) from public;
grant execute on function public.infra_team_contacts(text) to anon, authenticated;
