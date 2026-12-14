-- Routeur IA (clés Gemini, DeepSeek, ChatGPT), actions détaillées par l'IA, boîtes e-mail des employés.
-- À APPLIQUER sur le projet Supabase « aitech-site » (rfzghvhzlaecbriuoznp).

alter table public.notification_settings
  add column if not exists gemini_key_enc text,
  add column if not exists deepseek_key_enc text,
  add column if not exists openai_key_enc text;

-- Écrit les actions détaillées (par l'IA) dans une tâche : la personne concernée ou la direction.
create or replace function public.task_set_detail(p_id uuid, p_detail text) returns void language plpgsql security definer set search_path = public as $$
begin
  update task_instances set detail = left(p_detail, 4000)
  where id = p_id and (user_id = auth.uid() or has_perm('taches_equipe'));
  if not found then raise exception 'forbidden'; end if;
end $$;
grant execute on function public.task_set_detail(uuid, text) to authenticated;

-- Boîtes e-mail (IMAP) des employés : le mot de passe d'application est chiffré et n'est jamais lisible par le navigateur.
create table if not exists public.mail_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'imap' check (provider in ('imap', 'microsoft')),
  email text not null, host text not null default '', port int not null default 993, username text not null default '',
  password_enc text, refresh_enc text,
  last_sync timestamptz, created_at timestamptz not null default now()
);
alter table public.mail_accounts enable row level security;
revoke all on public.mail_accounts from anon, authenticated;
grant select (user_id, provider, email, host, port, username, last_sync, created_at), delete on public.mail_accounts to authenticated;
create policy "mail_accounts lecture" on public.mail_accounts for select to authenticated using (user_id = auth.uid());
create policy "mail_accounts suppression" on public.mail_accounts for delete to authenticated using (user_id = auth.uid());

create or replace function public.mail_account_save(p_token text, p_user uuid, p_email text, p_host text, p_port int, p_username text, p_pass text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  insert into mail_accounts (user_id, email, host, port, username, password_enc) values (p_user, p_email, p_host, p_port, p_username, p_pass)
  on conflict (user_id) do update set provider = 'imap', email = excluded.email, host = excluded.host, port = excluded.port, username = excluded.username, password_enc = excluded.password_enc, refresh_enc = null, last_sync = null;
end $$;
create or replace function public.mail_account_save_ms(p_token text, p_user uuid, p_email text, p_refresh text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  insert into mail_accounts (user_id, provider, email, refresh_enc) values (p_user, 'microsoft', p_email, p_refresh)
  on conflict (user_id) do update set provider = 'microsoft', email = excluded.email, refresh_enc = excluded.refresh_enc, password_enc = null, host = '', username = '', last_sync = null;
end $$;
create or replace function public.mail_account_set_refresh(p_token text, p_user uuid, p_refresh text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  update mail_accounts set refresh_enc = p_refresh where user_id = p_user and provider = 'microsoft';
end $$;
create or replace function public.mail_account_secret(p_token text, p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  return (select to_jsonb(m) from mail_accounts m where user_id = p_user);
end $$;
create or replace function public.mail_account_touch(p_token text, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  update mail_accounts set last_sync = now() where user_id = p_user;
end $$;
grant execute on function public.mail_account_save(text, uuid, text, text, int, text, text), public.mail_account_secret(text, uuid), public.mail_account_touch(text, uuid), public.mail_account_save_ms(text, uuid, text, text), public.mail_account_set_refresh(text, uuid, text) to anon, authenticated;
