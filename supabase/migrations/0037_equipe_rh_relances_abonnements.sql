-- 1) Les membres de l'équipe apparaissent directement dans les RH ; la fiche employé se complète dans RH.
alter table public.hr_employees add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.hr_employees add column if not exists contract_type text check (contract_type in ('cdi','cdd','stage','prestataire','autre'));
alter table public.hr_employees add column if not exists contract_end date;
alter table public.hr_employees add column if not exists department text;
alter table public.hr_employees add column if not exists birth_date date;
alter table public.hr_employees add column if not exists address text;
alter table public.hr_employees add column if not exists emergency_name text;
alter table public.hr_employees add column if not exists emergency_phone text;
alter table public.hr_employees add column if not exists cnps_number text;
create unique index if not exists hr_employees_user_uidx on public.hr_employees (user_id) where user_id is not null;

create or replace function public._hr_sync_member() returns trigger language plpgsql security definer set search_path = public as $$
declare mail text := coalesce(new.email, (select email from auth.users where id = new.user_id));
begin
  update hr_employees set user_id = new.user_id where user_id is null and mail is not null and lower(email) = lower(mail)
    and not exists (select 1 from hr_employees h where h.user_id = new.user_id);
  if exists (select 1 from hr_employees where user_id = new.user_id) then
    update hr_employees set full_name = coalesce(nullif(new.full_name, ''), full_name), email = coalesce(mail, email), phone = coalesce(nullif(new.phone, ''), phone) where user_id = new.user_id;
  else
    insert into hr_employees (user_id, full_name, email, phone, status) values (new.user_id, coalesce(nullif(new.full_name, ''), mail, 'Membre de l''équipe'), mail, nullif(new.phone, ''), case when new.active then 'actif' else 'sorti' end);
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists admins_hr_sync on public.admins;
create trigger admins_hr_sync after insert or update of full_name, email, phone on public.admins for each row execute function public._hr_sync_member();

-- Reprise de l'existant : lier les employés déjà saisis (même e-mail) puis créer les fiches manquantes.
update public.hr_employees h set user_id = a.user_id
  from public.admins a left join auth.users u on u.id = a.user_id
  where h.user_id is null and h.email is not null and lower(h.email) = lower(coalesce(a.email, u.email))
    and not exists (select 1 from public.hr_employees x where x.user_id = a.user_id);
insert into public.hr_employees (user_id, full_name, email, phone, status)
  select a.user_id, coalesce(nullif(a.full_name, ''), coalesce(a.email, u.email), 'Membre de l''équipe'), coalesce(a.email, u.email), nullif(a.phone, ''), case when a.active then 'actif' else 'sorti' end
  from public.admins a left join auth.users u on u.id = a.user_id
  where not exists (select 1 from public.hr_employees h where h.user_id = a.user_id);

-- 2) Abonnements : relance une semaine avant l'échéance, puis toutes les 48 h jusqu'au paiement.
create or replace function public.subscriptions_due(p_token text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'category', x.category, 'provider', x.provider, 'reference', x.reference, 'amount', x.amount, 'currency', x.currency,
      'period', x.period, 'next_due', x.next_due, 'days_left', x.dl, 'auto_renew', x.auto_renew,
      'owner', (select jsonb_build_object('name', a.full_name, 'email', coalesce(a.email, au.email), 'phone', a.phone) from admins a left join auth.users au on au.id = a.user_id where a.user_id = x.owner_id)))
    from (select s.*, (s.next_due - current_date) as dl from subscriptions s where s.status = 'actif') x
    where (x.dl in (7, 5, 3, 1, 0) or (x.dl < 0 and x.dl % 2 = 0))
      and not exists (select 1 from subscription_reminders r where r.subscription_id = x.id and r.due_on = x.next_due and r.stage = x.dl)
  ), '[]'::jsonb);
end $$;
