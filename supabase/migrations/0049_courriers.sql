-- Courriers : rédaction (IA), validation du DG, signature + cachet, envoi en PDF avec copies.
create sequence if not exists public.letter_seq;
create table if not exists public.letters (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('CO-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.letter_seq')::text, 4, '0')),
  kind text not null default 'courrier' check (kind in ('courrier', 'relance', 'client')),
  client_name text not null default '',
  recipient_name text,
  email text,
  subject text not null default '' check (char_length(subject) <= 200),
  body text not null default '' check (char_length(body) <= 12000),
  cc_emails text[] not null default '{}',
  status text not null default 'brouillon' check (status in ('brouillon', 'a_valider', 'valide', 'refuse', 'envoye')),
  ref_type text, ref_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  requested_at timestamptz,
  validated_by uuid references auth.users(id) on delete set null,
  validated_at timestamptz,
  dg_note text,
  sent_at timestamptz,
  sent_ok boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists letters_status_idx on public.letters (status, created_at desc);
alter table public.letters enable row level security;
drop policy if exists letters_all on public.letters;
create policy letters_all on public.letters for all to authenticated
  using (has_perm('courriers') or has_perm('courriers_valider'))
  with check (has_perm('courriers') or has_perm('courriers_valider'));

-- Seul le valideur (DG) peut valider, refuser ou marquer un courrier envoyé.
create or replace function public.letters_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('valide', 'refuse', 'envoye') and (tg_op = 'INSERT' or new.status is distinct from old.status) and not has_perm('courriers_valider') then
    raise exception 'forbidden';
  end if;
  return new;
end $$;
drop trigger if exists letters_guard on public.letters;
create trigger letters_guard before insert or update on public.letters for each row execute function public.letters_guard();
