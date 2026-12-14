-- Projets : rattachement à un devis, à un client (infogérance), à la comptabilité (factures, dépenses) et à des tâches existantes.
alter table public.dev_projects add column if not exists quote_id uuid references public.quotes(id) on delete set null;
alter table public.dev_projects add column if not exists infra_client_id uuid references public.infra_clients(id) on delete set null;
alter table public.dev_projects add column if not exists budget numeric check (budget is null or budget >= 0);
alter table public.acc_invoices add column if not exists project_id uuid references public.dev_projects(id) on delete set null;
alter table public.acc_expenses add column if not exists project_id uuid references public.dev_projects(id) on delete set null;
create index if not exists acc_invoices_project_idx on public.acc_invoices (project_id) where project_id is not null;
create index if not exists acc_expenses_project_idx on public.acc_expenses (project_id) where project_id is not null;

create or replace function public._proj_manage(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select _proj_staff() or exists (select 1 from dev_projects where id = p and owner = auth.uid())
$$;
grant execute on function public._proj_manage(uuid) to authenticated;

-- Liens visibles par toute personne qui voit le projet
create or replace function public.project_links(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not _proj_visible(p_project) then raise exception 'forbidden'; end if;
  select jsonb_build_object(
    'quote', (select jsonb_build_object('id', q.id, 'number', q.number, 'kind', q.kind, 'client_name', q.client_name, 'subject', q.subject, 'status', q.status) from quotes q where q.id = p.quote_id),
    'client', (select jsonb_build_object('id', c.id, 'name', c.name) from infra_clients c where c.id = p.infra_client_id),
    'budget', p.budget) into r from dev_projects p where p.id = p_project;
  return r;
end $$;
grant execute on function public.project_links(uuid) to authenticated;

-- Listes de choix (direction) : devis, clients, et pour la compta factures et dépenses
create or replace function public.project_link_options() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _proj_staff() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'quotes', coalesce((select jsonb_agg(x) from (select id, number, kind, client_name, subject from quotes order by created_at desc limit 200) x), '[]'::jsonb),
    'clients', coalesce((select jsonb_agg(x) from (select id, name from infra_clients where active order by name) x), '[]'::jsonb),
    'invoices', case when has_perm('compta') then coalesce((select jsonb_agg(x) from (select id, number, client_name, amount, project_id from acc_invoices where status <> 'annulee' order by created_at desc limit 200) x), '[]'::jsonb) else '[]'::jsonb end,
    'expenses', case when has_perm('compta') then coalesce((select jsonb_agg(x) from (select id, spent_on, description, beneficiary, amount, project_id from acc_expenses order by spent_on desc limit 200) x), '[]'::jsonb) else '[]'::jsonb end);
end $$;
grant execute on function public.project_link_options() to authenticated;

-- Situation comptable du projet (réservé à la comptabilité)
create or replace function public.project_finance(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm('compta') or not _proj_visible(p_project) then return null; end if;
  return jsonb_build_object(
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'client_name', i.client_name, 'amount', i.amount, 'status', i.status, 'paid', coalesce((select sum(amount) from acc_payments where invoice_id = i.id), 0)) order by i.issued_on) from acc_invoices i where i.project_id = p_project), '[]'::jsonb),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'spent_on', e.spent_on, 'description', coalesce(e.description, e.beneficiary, e.category), 'amount', e.amount) order by e.spent_on) from acc_expenses e where e.project_id = p_project), '[]'::jsonb));
end $$;
grant execute on function public.project_finance(uuid) to authenticated;

create or replace function public.project_link_accounting(p_project uuid, p_kind text, p_id uuid, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_perm('compta') or not _proj_manage(p_project) then raise exception 'forbidden'; end if;
  if p_kind = 'invoice' then update acc_invoices set project_id = case when p_on then p_project else null end where id = p_id and (p_on or project_id = p_project);
  elsif p_kind = 'expense' then update acc_expenses set project_id = case when p_on then p_project else null end where id = p_id and (p_on or project_id = p_project);
  else raise exception 'invalid'; end if;
end $$;
grant execute on function public.project_link_accounting(uuid, text, uuid, boolean) to authenticated;

-- Tâches existantes rattachables au projet
create or replace function public.project_attachable_tasks(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _proj_visible(p_project) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'day', i.day, 'status', i.status, 'who', coalesce(a.full_name, a.email)) order by i.day desc)
    from (select * from task_instances t where t.project_id is null and t.status <> 'fait' and t.day >= current_date - 30
          and (_proj_manage(p_project) or t.user_id = auth.uid()) order by t.day desc limit 300) i
    left join admins a on a.user_id = i.user_id), '[]'::jsonb);
end $$;
grant execute on function public.project_attachable_tasks(uuid) to authenticated;

create or replace function public.project_set_tasks(p_project uuid, p_ids uuid[], p_attach boolean) returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not _proj_visible(p_project) then raise exception 'forbidden'; end if;
  update task_instances set project_id = case when p_attach then p_project else null end
   where id = any(p_ids) and (_proj_manage(p_project) or user_id = auth.uid())
     and (case when p_attach then project_id is null else project_id = p_project end);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.project_set_tasks(uuid, uuid[], boolean) to authenticated;

-- Suppression : les tâches du projet peuvent être conservées (détachées) ou supprimées
create or replace function public.project_remove(p_project uuid, p_keep_tasks boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not _proj_manage(p_project) then raise exception 'forbidden'; end if;
  if p_keep_tasks then update task_instances set project_id = null where project_id = p_project; end if;
  delete from dev_projects where id = p_project;
end $$;
grant execute on function public.project_remove(uuid, boolean) to authenticated;
