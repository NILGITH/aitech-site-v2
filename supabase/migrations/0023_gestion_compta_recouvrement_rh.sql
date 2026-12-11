-- Gestion : comptabilité, recouvrement, ressources humaines (droits : compta, recouvrement, rh)
create table if not exists public.acc_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'banque' check (kind in ('caisse', 'banque', 'mobile_money')),
  number text,
  opening numeric not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.acc_invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  client_name text not null,
  client_email text,
  client_phone text,
  subject text,
  quote_id uuid references public.quotes(id) on delete set null,
  issued_on date not null default current_date,
  due_on date,
  amount numeric not null check (amount >= 0),
  status text not null default 'emise' check (status in ('brouillon', 'emise', 'annulee')),
  litigation boolean not null default false,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists acc_invoices_due_idx on public.acc_invoices (due_on);

create table if not exists public.acc_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.acc_invoices(id) on delete cascade,
  account_id uuid references public.acc_accounts(id) on delete set null,
  amount numeric not null check (amount > 0),
  paid_on date not null default current_date,
  mode text not null default 'virement' check (mode in ('especes', 'virement', 'cheque', 'mobile_money', 'carte', 'autre')),
  reference text,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists acc_payments_invoice_idx on public.acc_payments (invoice_id);

create table if not exists public.acc_expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null default current_date,
  category text not null default 'autre',
  beneficiary text,
  description text,
  amount numeric not null check (amount > 0),
  account_id uuid references public.acc_accounts(id) on delete set null,
  status text not null default 'paye' check (status in ('a_payer', 'paye')),
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.acc_dunning (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.acc_invoices(id) on delete cascade,
  kind text not null default 'email' check (kind in ('email', 'whatsapp', 'appel', 'visite', 'mise_en_demeure')),
  note text,
  promised_on date,
  sent boolean not null default false,
  done_by uuid,
  done_at timestamptz not null default now()
);
create index if not exists acc_dunning_invoice_idx on public.acc_dunning (invoice_id, done_at desc);

create table if not exists public.hr_employees (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  job text,
  email text,
  phone text,
  hired_on date,
  salary numeric not null default 0 check (salary >= 0),
  status text not null default 'actif' check (status in ('actif', 'absent', 'sorti')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.hr_payslips (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  year integer not null,
  month integer not null check (month between 1 and 12),
  base numeric not null default 0,
  bonus numeric not null default 0,
  deductions numeric not null default 0,
  status text not null default 'brouillon' check (status in ('brouillon', 'paye')),
  paid_on date,
  unique (employee_id, year, month)
);

create table if not exists public.hr_leaves (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  kind text not null default 'conge' check (kind in ('conge', 'maladie', 'permission', 'autre')),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'en_attente' check (status in ('en_attente', 'accepte', 'refuse')),
  note text,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

alter table public.acc_accounts enable row level security;
alter table public.acc_invoices enable row level security;
alter table public.acc_payments enable row level security;
alter table public.acc_expenses enable row level security;
alter table public.acc_dunning enable row level security;
alter table public.hr_employees enable row level security;
alter table public.hr_payslips enable row level security;
alter table public.hr_leaves enable row level security;

create policy "acc_accounts compta" on public.acc_accounts for all using (public.has_perm('compta')) with check (public.has_perm('compta'));
create policy "acc_expenses compta" on public.acc_expenses for all using (public.has_perm('compta')) with check (public.has_perm('compta'));
create policy "acc_invoices lire" on public.acc_invoices for select using (public.has_perm('compta') or public.has_perm('recouvrement'));
create policy "acc_invoices ecrire" on public.acc_invoices for insert with check (public.has_perm('compta'));
create policy "acc_invoices modifier" on public.acc_invoices for update using (public.has_perm('compta') or public.has_perm('recouvrement')) with check (public.has_perm('compta') or public.has_perm('recouvrement'));
create policy "acc_invoices supprimer" on public.acc_invoices for delete using (public.has_perm('compta'));
create policy "acc_payments lire" on public.acc_payments for select using (public.has_perm('compta') or public.has_perm('recouvrement'));
create policy "acc_payments ajouter" on public.acc_payments for insert with check (public.has_perm('compta') or public.has_perm('recouvrement'));
create policy "acc_payments modifier" on public.acc_payments for update using (public.has_perm('compta')) with check (public.has_perm('compta'));
create policy "acc_payments supprimer" on public.acc_payments for delete using (public.has_perm('compta'));
create policy "acc_dunning tous" on public.acc_dunning for all using (public.has_perm('compta') or public.has_perm('recouvrement')) with check (public.has_perm('compta') or public.has_perm('recouvrement'));
create policy "hr_employees rh" on public.hr_employees for all using (public.has_perm('rh')) with check (public.has_perm('rh'));
create policy "hr_payslips rh" on public.hr_payslips for all using (public.has_perm('rh')) with check (public.has_perm('rh'));
create policy "hr_leaves rh" on public.hr_leaves for all using (public.has_perm('rh')) with check (public.has_perm('rh'));

create or replace view public.acc_invoice_balances with (security_invoker = true) as
select i.*, coalesce(p.paid, 0) as paid, i.amount - coalesce(p.paid, 0) as remaining,
  case when i.status = 'emise' and i.due_on is not null and i.due_on < current_date and i.amount - coalesce(p.paid, 0) > 0 then current_date - i.due_on else 0 end as days_late
from public.acc_invoices i
left join (select invoice_id, sum(amount) as paid from public.acc_payments group by invoice_id) p on p.invoice_id = i.id;

create or replace view public.acc_account_balances with (security_invoker = true) as
select a.*, a.opening
  + coalesce((select sum(amount) from public.acc_payments p where p.account_id = a.id), 0)
  - coalesce((select sum(amount) from public.acc_expenses e where e.account_id = a.id and e.status = 'paye'), 0) as balance
from public.acc_accounts a;

create or replace function public.acc_next_invoice_number() returns text
language plpgsql stable security definer set search_path = public as $$
declare n integer;
begin
  if not (public.has_perm('compta')) then raise exception 'forbidden'; end if;
  select coalesce(max((regexp_replace(number, '^.*-', ''))::integer), 0) + 1 into n from public.acc_invoices where number like 'FAC-' || to_char(current_date, 'YYYY') || '-%' and number ~ '-[0-9]+$';
  return 'FAC-' || to_char(current_date, 'YYYY') || '-' || lpad(n::text, 3, '0');
end $$;
grant execute on function public.acc_next_invoice_number() to authenticated;

-- Droits : trois nouveaux modules, donnés au profil Administration et comptabilité.
update public.roles set permissions = (select array(select distinct unnest(permissions || array['compta', 'recouvrement', 'rh']))) where poste = 'admin';

-- Tâches du poste Administration reliées aux nouveaux modules
update task_templates set tool='Gestion > Comptabilité (encaissements)' where poste='admin' and title like 'Pointer les encaissements%';
update task_templates set tool='Gestion > Recouvrement', detail='Ouvrir Recouvrement, traiter les factures en retard, enregistrer chaque relance (e-mail, WhatsApp, appel) avec la promesse de paiement.' where poste='admin' and title like 'Relancer les créances%';
update task_templates set tool='Gestion > Comptabilité' where poste='admin' and (title like 'Enregistrer factures%' or title like 'Émettre les factures%' or title like 'Mettre à jour le rapport du soir%' or title like 'Publier le tableau de bord financier%' or title like 'Point trésorerie%');
update task_templates set tool='Gestion > Ressources humaines', detail='Générer les bulletins du mois, saisir primes et retenues, puis payer : la dépense de salaire se crée toute seule en comptabilité.' where poste='admin' and title like 'Préparer les éléments de paie%';
update task_templates set tool='Gestion > Comptabilité (dépenses)' where poste='admin' and title like 'Régler les fournisseurs%';
insert into task_templates (poste, freq, days, month_rule, time_slot, title, detail, deliverable, indicator, tool, optional, active, position)
select 'admin','semaine','3',null,'11:00','Traiter les demandes de congé et d''absence en attente','Accepter ou refuser les demandes et vérifier qu''aucun service n''est sans personne.','Demandes traitées','Demandes en attente = 0','Gestion > Ressources humaines',false,true,13
where not exists (select 1 from task_templates where poste='admin' and title like 'Traiter les demandes de congé%');
insert into task_templates (poste, freq, days, month_rule, time_slot, title, detail, deliverable, indicator, tool, optional, active, position)
select 'admin','semaine','1',null,'11:30','Revue des impayés et des dossiers contentieux avec la direction','Lister les factures en retard de plus de 30 jours, décider des mises en demeure et des passages en contentieux.','Liste des impayés validée','Taux de recouvrement','Gestion > Recouvrement',false,true,14
where not exists (select 1 from task_templates where poste='admin' and title like 'Revue des impayés%');
insert into task_templates (poste, freq, days, month_rule, time_slot, title, detail, deliverable, indicator, tool, optional, active, position)
select 'admin','mensuel',null,'fin',null,'Clôturer le mois : comptes rapprochés, factures émises, dépenses saisies','Vérifier que chaque encaissement est rattaché à un compte et que toutes les dépenses du mois sont saisies.','Mois clôturé','Soldes des comptes = relevés','Gestion > Comptabilité',false,true,15
where not exists (select 1 from task_templates where poste='admin' and title like 'Clôturer le mois%');

-- Cachet des documents : stockage d'images + réglages publics en lecture
insert into storage.buckets (id, name, public, file_size_limit) values ('media','media',true, 5242880) on conflict (id) do nothing;
create table if not exists public.doc_settings (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.doc_settings enable row level security;
create policy "doc_settings lecture" on public.doc_settings for select using (true);
create policy "doc_settings ecriture" on public.doc_settings for all using (public.has_perm('parametres')) with check (public.has_perm('parametres'));
create policy "media lecture" on storage.objects for select using (bucket_id = 'media');
create policy "media envoi" on storage.objects for insert to authenticated with check (bucket_id = 'media' and (public.has_perm('parametres') or public.has_perm('contenus')));
