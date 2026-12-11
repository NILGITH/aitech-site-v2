-- Durcissement des droits : les visiteurs anonymes ne lisent que les contenus publics et n'écrivent que les demandes de devis et le sondage.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke insert, update, delete on all tables in schema public from anon;
grant insert on public.quote_requests, public.poll_votes to anon;
do $$ declare r record; pub text[] := array['events','faqs','doc_settings','installment_rules','posts','products','projects','services','site_settings','slides','solutions','team_members','trainings','training_modules','events_public'];
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v') and not (c.relname = any(pub)) loop
    execute format('revoke select on public.%I from anon', r.relname);
  end loop;
end $$;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter view public.events_public set (security_invoker = true);

-- Les tâches de l'équipe démarrent le lundi 14 décembre 2026.
create or replace function public.tasks_ensure_me(p_day date) returns integer language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or p_day < date '2026-12-14' or p_day < current_date - 7 or p_day > current_date + 1 then return 0; end if;
  return _tasks_gen(auth.uid(), p_day);
end $f$;
create or replace function public.tasks_ensure_all(p_day date) returns integer language plpgsql security definer set search_path to 'public' as $f$
declare u record; n int := 0;
begin
  if not has_perm('taches_equipe') then raise exception 'forbidden'; end if;
  if p_day < date '2026-12-14' or p_day < current_date - 30 or p_day > current_date + 1 then return 0; end if;
  for u in select user_id from admins where active loop n := n + _tasks_gen(u.user_id, p_day); end loop;
  return n;
end $f$;
