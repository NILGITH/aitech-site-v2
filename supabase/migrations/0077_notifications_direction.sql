-- Notifications de comptabilité et rapports : uniquement la Direction générale (DG) et la Direction administrative et financière (DAF)
do $$ declare t text; c text; begin
  foreach t in array array['roles','admins','staff_invites','task_templates','task_metrics','task_indicators','task_phase_priorities'] loop
    for c in select conname from pg_constraint where conrelid = ('public.' || t)::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%''dg''%' loop
      execute format('alter table public.%I drop constraint %I', t, c);
    end loop;
    execute format('alter table public.%I add constraint %I check (poste in (''dg'',''technicien'',''devops'',''dev_web'',''dev_mobile'',''commercial'',''resp_com'',''community'',''admin'',''cyber'',''daf''))', t, t || '_poste_ck');
  end loop;
end $$;

-- Coordonnées du DG et du DAF (e-mail et WhatsApp)
create or replace function public.direction_contacts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (public.has_perm('compta') or public.has_perm('recouvrement') or public.has_perm('taches') or public.has_perm('rh')) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'name', a.full_name, 'email', coalesce(a.email, au.email), 'phone', a.phone,
           'dg', 'dg' = any(coalesce(public._postes(a.user_id), '{}'::text[]))))
    from public.admins a left join auth.users au on au.id = a.user_id
   where a.active and coalesce(public._postes(a.user_id), '{}'::text[]) && array['dg','daf']), '[]'::jsonb);
end $$;
revoke execute on function public.direction_contacts() from public, anon;
grant execute on function public.direction_contacts() to authenticated;

-- Même liste pour les traitements automatiques (jeton d'accès, sans session)
create or replace function public.direction_contacts_cron(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare n notification_settings%rowtype;
begin
  select * into n from notification_settings where id = 1;
  if n.access_hash is null or encode(extensions.digest(p_token, 'sha256'), 'hex') <> n.access_hash then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', a.full_name, 'email', coalesce(a.email, au.email), 'phone', a.phone))
    from public.admins a left join auth.users au on au.id = a.user_id
   where a.active and coalesce(public._postes(a.user_id), '{}'::text[]) && array['dg','daf']), '[]'::jsonb);
end $$;
revoke execute on function public.direction_contacts_cron(text) from public;
grant execute on function public.direction_contacts_cron(text) to anon, authenticated;

-- Les alertes de comptabilité ne vont plus qu'à la direction (DG + DAF)
create or replace function public.compta_notify_contacts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (public.has_perm('compta') or public.has_perm('recouvrement')) then raise exception 'forbidden'; end if;
  return public.direction_contacts();
end $$;
revoke execute on function public.compta_notify_contacts() from public, anon;
grant execute on function public.compta_notify_contacts() to authenticated;

-- Rapport du soir : DG + DAF
create or replace function public.task_dg_contacts() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm('taches') then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', a.full_name, 'email', coalesce(a.email, au.email), 'phone', a.phone))
    from admins a left join auth.users au on au.id = a.user_id where a.active and coalesce(_postes(a.user_id), '{}'::text[]) && array['dg','daf']), '[]'::jsonb);
end $$;
grant execute on function public.task_dg_contacts() to authenticated;

-- Point d'équipe quotidien : DG + DAF
create or replace function public.tasks_cron(p_token text, p_kind text, p_day date) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  n notification_settings%rowtype; prev date; out jsonb := '[]'::jsonb; dgs jsonb := '[]'::jsonb;
  u record; opens int; late int; titles jsonb; ins int;
begin
  select * into n from notification_settings where id = 1;
  if n.access_hash is null or encode(extensions.digest(p_token, 'sha256'), 'hex') <> n.access_hash then raise exception 'forbidden'; end if;
  if not is_workday(p_day) or p_day < (select min(starts) from task_phases) then return jsonb_build_object('rows', '[]'::jsonb, 'dg', '[]'::jsonb); end if;
  prev := prev_workday_of(p_day - 1);
  for u in select a.user_id, a.full_name, coalesce(a.email, au.email) email, a.phone, _postes(a.user_id) postes
           from admins a left join auth.users au on au.id = a.user_id
           where a.active and cardinality(coalesce(_postes(a.user_id), '{}'::text[])) > 0 loop
    perform _tasks_gen(u.user_id, p_day);
    select count(*) into opens from task_instances where user_id = u.user_id and day = p_day and status <> 'fait' and not optional;
    select count(*) into late from task_instances where user_id = u.user_id and day < p_day and day >= p_day - 14 and status <> 'fait' and freq is distinct from 'quotidien' and not optional;
    select coalesce(jsonb_agg(title order by time_slot, created_at), '[]'::jsonb) into titles from (select title, time_slot, created_at from task_instances where user_id = u.user_id and day = p_day and not optional order by time_slot, created_at limit 40) q;
    if p_kind = 'matin' then
      insert into task_relances (user_id, day, kind, detail) values (u.user_id, p_day, 'matin', opens || ' tâches') on conflict do nothing; get diagnostics ins = row_count;
      if ins > 0 then out := out || jsonb_build_array(jsonb_build_object('user_id', u.user_id, 'name', u.full_name, 'email', u.email, 'phone', u.phone, 'poste', u.postes[1], 'postes', to_jsonb(u.postes), 'open', opens, 'late', late, 'titles', titles)); end if;
    elsif p_kind = 'rapport' then
      if not exists (select 1 from task_reports where user_id = u.user_id and day = p_day) then
        insert into task_relances (user_id, day, kind, detail) values (u.user_id, p_day, 'rapport', opens || ' à finir') on conflict do nothing; get diagnostics ins = row_count;
        if ins > 0 then out := out || jsonb_build_array(jsonb_build_object('user_id', u.user_id, 'name', u.full_name, 'email', u.email, 'phone', u.phone, 'poste', u.postes[1], 'postes', to_jsonb(u.postes), 'open', opens, 'late', late)); end if;
      end if;
    elsif p_kind = 'hier' then
      if exists (select 1 from task_instances where user_id = u.user_id and day = prev) or late > 0 or not exists (select 1 from task_reports where user_id = u.user_id and day = prev) then
        insert into task_relances (user_id, day, kind, detail) values (u.user_id, p_day, 'hier', 'bilan de la veille') on conflict do nothing; get diagnostics ins = row_count;
        if ins > 0 then
          select count(*) into opens from task_instances where user_id = u.user_id and day = prev and status <> 'fait' and not optional;
          out := out || jsonb_build_array(jsonb_build_object('user_id', u.user_id, 'name', u.full_name, 'email', u.email, 'phone', u.phone, 'poste', u.postes[1], 'postes', to_jsonb(u.postes), 'late', late, 'open_prev', opens,
            'no_report', not exists (select 1 from task_reports where user_id = u.user_id and day = prev)));
        end if;
      end if;
    end if;
  end loop;
  if p_kind = 'hier' and jsonb_array_length(out) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('name', a.full_name, 'email', coalesce(a.email, au.email), 'phone', a.phone)), '[]'::jsonb) into dgs
      from admins a left join auth.users au on au.id = a.user_id where a.active and coalesce(_postes(a.user_id), '{}'::text[]) && array['dg','daf'];
  end if;
  return jsonb_build_object('rows', out, 'dg', dgs, 'prev', prev);
end $$;

grant execute on function public.tasks_cron(text, text, date) to anon, authenticated;
