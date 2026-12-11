-- Tâches automatiques (demandes de devis, devis, proformas, factures) + projets de développement.
-- (Appliqué via la migration Supabase « taches_automatiques_et_projets ».)

alter table public.task_instances
  add column if not exists ref_type text, add column if not exists ref_id uuid, add column if not exists ref_key text, add column if not exists project_id uuid;
create unique index if not exists task_instances_ref_key on public.task_instances (ref_key) where ref_key is not null;
create index if not exists task_instances_ref on public.task_instances (ref_id) where ref_id is not null;

-- Premier jour de tâches : lundi 14 décembre 2026, jamais un week-end.
create or replace function public._task_day(d date) returns date language sql immutable as $$
  select case when x < date '2026-12-14' then date '2026-12-14' else x end
  from (select case extract(isodow from d)::int when 6 then d + 2 when 7 then d + 1 else d end as x) s
$$;
create or replace function public._due(d date, n int) returns date language plpgsql immutable as $$
declare x date := d; k int := 0;
begin
  while k < n loop x := x + 1; if extract(isodow from x)::int <= 5 then k := k + 1; end if; end loop;
  return x;
end $$;

-- Crée la tâche pour chaque personne active ayant l'un des postes ; à défaut, pour la direction.
create or replace function public._auto_task(p_postes text[], p_type text, p_ref uuid, p_key text, p_title text, p_detail text, p_due date, p_deliv text, p_prio text default 'normale')
returns int language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0; c int; users uuid[];
begin
  select array_agg(a.user_id) into users from admins a where a.active and coalesce(_postes(a.user_id), '{}'::text[]) && p_postes;
  if users is null then select array_agg(a.user_id) into users from admins a where a.active and coalesce(_postes(a.user_id), '{}'::text[]) && array['dg']; end if;
  foreach u in array coalesce(users, '{}'::uuid[]) loop
    insert into task_instances (user_id, day, source, freq, title, detail, due, priority, deliverable, ref_type, ref_id, ref_key)
    values (u, _task_day(current_date), 'dg', 'ponctuelle', left(p_title, 200), left(p_detail, 900), p_due, p_prio, p_deliv, p_type, p_ref, p_key || '|' || u)
    on conflict do nothing;
    get diagnostics c = row_count; n := n + c;
  end loop;
  return n;
end $$;
create or replace function public._auto_close(p_ref uuid) returns void language sql security definer set search_path = public as $$
  update task_instances set status = 'fait', done_at = coalesce(done_at, now()) where ref_id = p_ref and status <> 'fait';
$$;
revoke execute on function public._auto_task(text[], text, uuid, text, text, text, date, text, text), public._auto_close(uuid) from public, anon, authenticated;

-- Demande de devis reçue depuis le site → commercial
create or replace function public._trg_qr_tasks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform _auto_task(array['commercial', 'resp_com'], 'demande_devis', new.id, 'qr:' || new.id,
      'Demande de devis · ' || coalesce(nullif(new.company, ''), new.name) || ' · ' || coalesce(new.subject, ''),
      'Contact : ' || new.name || ' · ' || coalesce(new.phone, '') || ' · ' || coalesce(new.email, '') || E'\n' || left(coalesce(new.message, ''), 600),
      _due(current_date, 1), 'Client rappelé et devis préparé (Clients et ventes › Demandes de devis)');
  elsif new.status::text in ('done', 'archived') then
    perform _auto_close(new.id);
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists qr_tasks on public.quote_requests;
create trigger qr_tasks after insert or update of status on public.quote_requests for each row execute function public._trg_qr_tasks();

-- Devis et proformas
create or replace function public._trg_quote_tasks() returns trigger language plpgsql security definer set search_path = public as $$
declare lbl text := case new.kind when 'proforma' then 'proforma' else 'devis' end;
begin
  if tg_op = 'INSERT' and new.status = 'brouillon' then
    if new.kind = 'devis' then
      perform _auto_task(array['commercial', 'resp_com'], 'devis_prepare', new.id, 'qp:' || new.id, 'Finaliser et envoyer le devis ' || coalesce(new.number, '') || ' · ' || coalesce(new.client_name, ''),
        coalesce(new.subject, ''), _due(current_date, 2), 'Devis envoyé au client');
    else
      perform _auto_task(array['admin'], 'proforma_prepare', new.id, 'qp:' || new.id, 'Vérifier et envoyer la proforma ' || coalesce(new.number, '') || ' · ' || coalesce(new.client_name, ''),
        coalesce(new.subject, ''), _due(current_date, 1), 'Proforma envoyée au client');
    end if;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    perform _auto_close(new.id);
    if new.status = 'envoye' then
      if new.kind = 'devis' then
        perform _auto_task(array['commercial', 'resp_com'], 'devis_relance', new.id, 'qs:' || new.id, 'Relancer le client : devis ' || coalesce(new.number, '') || ' · ' || coalesce(new.client_name, ''),
          'Devis envoyé. Obtenir une réponse (acceptation ou refus).', _due(current_date, 3), 'Réponse du client enregistrée');
      else
        perform _auto_task(array['admin'], 'proforma_suivi', new.id, 'qs:' || new.id, 'Suivre le règlement de la proforma ' || coalesce(new.number, '') || ' · ' || coalesce(new.client_name, ''),
          'Proforma envoyée. Vérifier le paiement ou l''accord du client.', _due(current_date, 5), 'Paiement ou accord confirmé');
      end if;
    elsif new.status = 'accepte' then
      perform _auto_task(array['admin'], 'devis_facturer', new.id, 'qa:' || new.id, 'Facturer le ' || lbl || ' accepté ' || coalesce(new.number, '') || ' · ' || coalesce(new.client_name, ''),
        coalesce(new.subject, ''), _due(current_date, 1), 'Facture émise (Gestion › Comptabilité)');
    end if;
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists quote_tasks on public.quotes;
create trigger quote_tasks after insert or update of status on public.quotes for each row execute function public._trg_quote_tasks();

-- Factures et encaissements
create or replace function public._trg_invoice_tasks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'emise' and (tg_op = 'INSERT' or old.status is distinct from 'emise') then
    if new.quote_id is not null then perform _auto_close(new.quote_id); end if;
    perform _auto_task(array['admin'], 'facture', new.id, 'if:' || new.id, 'Suivre l''encaissement · facture ' || coalesce(new.number, '') || ' · ' || coalesce(new.client_name, ''),
      'Montant : ' || to_char(new.amount, 'FM999G999G999G999') || ' FCFA · échéance ' || coalesce(to_char(new.due_on, 'DD/MM/YYYY'), 'non fixée'), coalesce(new.due_on, _due(current_date, 10)), 'Facture encaissée en totalité');
  elsif new.status = 'annulee' then
    perform _auto_close(new.id);
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists invoice_tasks on public.acc_invoices;
create trigger invoice_tasks after insert or update of status on public.acc_invoices for each row execute function public._trg_invoice_tasks();

create or replace function public._trg_payment_tasks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from acc_invoice_balances b where b.id = new.invoice_id and b.remaining <= 0) then perform _auto_close(new.invoice_id); end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists payment_tasks on public.acc_payments;
create trigger payment_tasks after insert on public.acc_payments for each row execute function public._trg_payment_tasks();

-- Relances hebdomadaires : factures échues non soldées et devis restés sans réponse (chaque jour ouvré, 7 h 30)
create or replace function public.auto_tasks_daily() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; wk text := to_char(current_date, 'IYYY-IW');
begin
  for r in select * from acc_invoice_balances where status = 'emise' and days_late > 0 and remaining > 0 loop
    n := n + _auto_task(array['admin'], 'facture_relance', r.id, 'ir:' || r.id || ':' || wk, 'Relancer le règlement · facture ' || coalesce(r.number, '') || ' · ' || coalesce(r.client_name, ''),
      'Impayé de ' || to_char(r.remaining, 'FM999G999G999G999') || ' FCFA, en retard de ' || r.days_late || ' jours.', current_date, 'Client relancé et réponse notée (Gestion › Recouvrement)', case when r.days_late > 30 then 'haute' else 'normale' end);
  end loop;
  for r in select * from quotes where status = 'envoye' and kind = 'devis' and coalesce(sent_at, created_at) < now() - interval '7 days' and not archived loop
    n := n + _auto_task(array['commercial', 'resp_com'], 'devis_relance', r.id, 'qw:' || r.id || ':' || wk, 'Devis sans réponse · ' || coalesce(r.number, '') || ' · ' || coalesce(r.client_name, ''),
      'Envoyé depuis plus de 7 jours : relancer le client.', current_date, 'Réponse du client obtenue');
  end loop;
  return n;
end $$;
revoke execute on function public.auto_tasks_daily() from public, anon, authenticated;
create extension if not exists pg_cron;
select cron.schedule('auto-tasks-daily', '30 7 * * 1-5', 'select public.auto_tasks_daily()');

-- ---------- Projets de développement
create table if not exists public.dev_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  client text, description text,
  status text not null default 'en_cours' check (status in ('planifie', 'en_cours', 'suspendu', 'termine')),
  starts date, ends date,
  owner uuid not null default auth.uid() references auth.users(id),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.dev_project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.dev_projects(id) on delete cascade,
  kind text not null default 'cahier' check (kind in ('cahier', 'planning', 'autre')),
  name text not null, path text not null, size bigint,
  uploaded_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.task_instances add constraint task_instances_project_fk foreign key (project_id) references public.dev_projects(id) on delete cascade;
create index if not exists task_instances_project on public.task_instances (project_id) where project_id is not null;

create or replace function public._proj_staff() returns boolean language sql stable security definer set search_path = public as $$
  select has_perm('taches_equipe') or coalesce(_postes(auth.uid()) && array['dg'], false)
$$;
create or replace function public._proj_can() returns boolean language sql stable security definer set search_path = public as $$
  select _proj_staff() or coalesce(_postes(auth.uid()) && array['dev_web', 'dev_mobile', 'devops'], false)
$$;
create or replace function public._proj_visible(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select _proj_staff() or exists (select 1 from dev_projects where id = p and owner = auth.uid())
    or exists (select 1 from task_instances where project_id = p and user_id = auth.uid())
$$;
grant execute on function public._proj_staff(), public._proj_can(), public._proj_visible(uuid) to authenticated;

alter table public.dev_projects enable row level security;
alter table public.dev_project_files enable row level security;
revoke all on public.dev_projects, public.dev_project_files from anon;
create policy "projets lecture" on public.dev_projects for select to authenticated using (_proj_visible(id));
create policy "projets creation" on public.dev_projects for insert to authenticated with check (_proj_can() and owner = auth.uid());
create policy "projets modification" on public.dev_projects for update to authenticated using (_proj_staff() or owner = auth.uid()) with check (_proj_staff() or owner = auth.uid());
create policy "projets suppression" on public.dev_projects for delete to authenticated using (_proj_staff() or owner = auth.uid());
create policy "fichiers lecture" on public.dev_project_files for select to authenticated using (_proj_visible(project_id));
create policy "fichiers ajout" on public.dev_project_files for insert to authenticated with check (_proj_can() and _proj_visible(project_id) and uploaded_by = auth.uid());
create policy "fichiers suppression" on public.dev_project_files for delete to authenticated using (_proj_staff() or uploaded_by = auth.uid());

-- Stockage privé des cahiers des charges et plannings
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('projets', 'projets', false, 20971520, array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'text/plain', 'text/markdown', 'application/msword', 'application/vnd.ms-excel', 'application/zip', 'application/octet-stream'])
on conflict (id) do nothing;
create policy "projets fichiers lecture" on storage.objects for select to authenticated using (bucket_id = 'projets' and _proj_can());
create policy "projets fichiers ajout" on storage.objects for insert to authenticated with check (bucket_id = 'projets' and _proj_can());
create policy "projets fichiers suppression" on storage.objects for delete to authenticated using (bucket_id = 'projets' and (_proj_staff() or owner = auth.uid()));

-- Création des tâches du projet (import, saisie, extraction validée) : une tâche par ligne, avec dates
create or replace function public.project_add_tasks(p_project uuid, p_tasks jsonb) returns int language plpgsql security definer set search_path = public as $$
declare pr dev_projects%rowtype; t jsonb; n int := 0; who uuid; s date; e date; ttl text; boss boolean;
begin
  if auth.uid() is null or not _proj_can() then raise exception 'forbidden'; end if;
  select * into pr from dev_projects where id = p_project;
  if pr.id is null or not _proj_visible(p_project) then raise exception 'forbidden'; end if;
  boss := _proj_staff() or pr.owner = auth.uid();
  if jsonb_typeof(p_tasks) <> 'array' or jsonb_array_length(p_tasks) > 300 then raise exception 'invalid'; end if;
  for t in select * from jsonb_array_elements(p_tasks) loop
    ttl := left(trim(coalesce(t->>'title', '')), 160);
    if ttl = '' then continue; end if;
    who := auth.uid();
    if boss and nullif(t->>'assignee', '') is not null and exists (select 1 from admins where user_id = (t->>'assignee')::uuid and active) then who := (t->>'assignee')::uuid; end if;
    s := nullif(t->>'starts', '')::date; e := nullif(t->>'due', '')::date;
    if e is not null and s is not null and e < s then e := s; end if;
    insert into task_instances (user_id, day, source, freq, title, detail, due, deliverable, project_id, ref_type, ref_id, created_by)
    values (who, _task_day(greatest(coalesce(s, current_date), current_date)), 'dg', 'ponctuelle', left(pr.name || ' · ' || ttl, 200),
      left('Projet : ' || pr.name || coalesce(' (' || pr.client || ')', '') || coalesce(E'\n' || nullif(t->>'detail', ''), '') || coalesce(E'\nDébut prévu : ' || to_char(s, 'DD/MM/YYYY'), ''), 900),
      coalesce(e, s), left(nullif(t->>'deliverable', ''), 300), p_project, 'projet', p_project, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function public.project_add_tasks(uuid, jsonb) to authenticated;

-- Toutes les tâches d'un projet (pour son responsable et la direction)
create or replace function public.project_tasks(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _proj_visible(p_project) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'day', i.day, 'due', i.due, 'status', i.status, 'user_id', i.user_id, 'who', coalesce(a.full_name, a.email)) order by i.day, i.created_at)
    from task_instances i left join admins a on a.user_id = i.user_id where i.project_id = p_project), '[]'::jsonb);
end $$;
grant execute on function public.project_tasks(uuid) to authenticated;
create or replace function public.project_people() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _proj_can() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'name', coalesce(a.full_name, a.email), 'email', a.email) order by a.full_name) from admins a where a.active), '[]'::jsonb);
end $$;
grant execute on function public.project_people() to authenticated;
