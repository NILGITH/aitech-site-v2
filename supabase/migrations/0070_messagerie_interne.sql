-- Messagerie interne : discussions entre collaborateurs, groupes, sujets (fils) et messages automatiques conservés.
-- Lecture réservée aux membres d'une discussion ; création de discussions, de groupes et marquage « lu » par fonctions.

create or replace function public.chat_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and active);
$$;
revoke all on function public.chat_active() from public, anon;
grant execute on function public.chat_active() to authenticated;

create table if not exists public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct','group','auto')),
  name text check (name is null or char_length(name) between 1 and 80),
  direct_key text unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
create unique index if not exists chat_rooms_auto_uniq on public.chat_rooms (kind) where kind = 'auto';

create table if not exists public.chat_members (
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists chat_members_user_idx on public.chat_members (user_id);

create table if not exists public.chat_topics (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists chat_topics_room_idx on public.chat_topics (room_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  topic_id uuid references public.chat_topics(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  kind text not null default 'text' check (kind in ('text','auto')),
  body text not null check (char_length(body) between 1 and 4000),
  reply_to uuid references public.chat_messages(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_room_idx on public.chat_messages (room_id, created_at desc);

alter table public.chat_rooms enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_topics enable row level security;
alter table public.chat_messages enable row level security;

create or replace function public.chat_member(p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_members m where m.room_id = p_room and m.user_id = auth.uid())
    and public.chat_active();
$$;
revoke all on function public.chat_member(uuid) from public, anon;
grant execute on function public.chat_member(uuid) to authenticated;

drop policy if exists "chat_rooms voir" on public.chat_rooms;
create policy "chat_rooms voir" on public.chat_rooms for select to authenticated using (public.chat_member(id));
drop policy if exists "chat_members voir" on public.chat_members;
create policy "chat_members voir" on public.chat_members for select to authenticated using (public.chat_member(room_id));
drop policy if exists "chat_topics voir" on public.chat_topics;
create policy "chat_topics voir" on public.chat_topics for select to authenticated using (public.chat_member(room_id));
drop policy if exists "chat_topics creer" on public.chat_topics;
create policy "chat_topics creer" on public.chat_topics for insert to authenticated
  with check (public.chat_member(room_id) and created_by = auth.uid()
    and exists (select 1 from public.chat_rooms r where r.id = room_id and r.kind <> 'auto'));
drop policy if exists "chat_messages voir" on public.chat_messages;
create policy "chat_messages voir" on public.chat_messages for select to authenticated using (public.chat_member(room_id));
drop policy if exists "chat_messages ecrire" on public.chat_messages;
create policy "chat_messages ecrire" on public.chat_messages for insert to authenticated
  with check (public.chat_member(room_id) and user_id = auth.uid() and kind = 'text'
    and exists (select 1 from public.chat_rooms r where r.id = room_id and r.kind <> 'auto')
    and (topic_id is null or exists (select 1 from public.chat_topics t where t.id = topic_id and t.room_id = chat_messages.room_id))
    and (reply_to is null or exists (select 1 from public.chat_messages p where p.id = reply_to and p.room_id = chat_messages.room_id)));

-- Dernier message de la discussion (tri de la liste) : fonction de déclencheur, jamais appelable par l'application.
create or replace function public.chat_touch_room() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.chat_rooms set last_message_at = new.created_at where id = new.room_id;
  return new;
end $$;
revoke all on function public.chat_touch_room() from public, anon, authenticated;
drop trigger if exists chat_messages_touch on public.chat_messages;
create trigger chat_messages_touch after insert on public.chat_messages for each row execute function public.chat_touch_room();

-- Collaborateurs que l'on peut inviter.
create or replace function public.chat_directory() returns table (user_id uuid, name text)
language sql stable security definer set search_path = public as $$
  select a.user_id, coalesce(nullif(a.full_name, ''), a.email, (select u.email from auth.users u where u.id = a.user_id))
  from public.admins a where a.active and public.chat_active() order by 2;
$$;
revoke all on function public.chat_directory() from public, anon;
grant execute on function public.chat_directory() to authenticated;

create or replace function public.chat_open_direct(p_other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare k text; rid uuid;
begin
  if not public.chat_active() then raise exception 'Accès refusé'; end if;
  if p_other is null or p_other = auth.uid() then raise exception 'Choisissez un autre collaborateur'; end if;
  if not exists (select 1 from public.admins where user_id = p_other and active) then raise exception 'Collaborateur introuvable'; end if;
  k := least(auth.uid()::text, p_other::text) || ':' || greatest(auth.uid()::text, p_other::text);
  select id into rid from public.chat_rooms where direct_key = k;
  if rid is null then
    insert into public.chat_rooms (kind, direct_key, created_by) values ('direct', k, auth.uid()) returning id into rid;
    insert into public.chat_members (room_id, user_id) values (rid, auth.uid()), (rid, p_other);
  end if;
  return rid;
end $$;
revoke all on function public.chat_open_direct(uuid) from public, anon;
grant execute on function public.chat_open_direct(uuid) to authenticated;

create or replace function public.chat_create_group(p_name text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; u uuid;
begin
  if not public.chat_active() then raise exception 'Accès refusé'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 1 then raise exception 'Donnez un nom au groupe'; end if;
  insert into public.chat_rooms (kind, name, created_by) values ('group', left(btrim(p_name), 80), auth.uid()) returning id into rid;
  insert into public.chat_members (room_id, user_id, role) values (rid, auth.uid(), 'admin');
  foreach u in array coalesce(p_members, '{}') loop
    if u <> auth.uid() and exists (select 1 from public.admins where user_id = u and active) then
      insert into public.chat_members (room_id, user_id) values (rid, u) on conflict do nothing;
    end if;
  end loop;
  return rid;
end $$;
revoke all on function public.chat_create_group(text, uuid[]) from public, anon;
grant execute on function public.chat_create_group(text, uuid[]) to authenticated;

create or replace function public.chat_add_members(p_room uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if not exists (select 1 from public.chat_members m join public.chat_rooms r on r.id = m.room_id
                 where m.room_id = p_room and m.user_id = auth.uid() and m.role = 'admin' and r.kind = 'group') or not public.chat_active() then
    raise exception 'Seul l’administrateur du groupe peut ajouter des membres';
  end if;
  foreach u in array coalesce(p_members, '{}') loop
    if exists (select 1 from public.admins where user_id = u and active) then
      insert into public.chat_members (room_id, user_id) values (p_room, u) on conflict do nothing;
    end if;
  end loop;
end $$;
revoke all on function public.chat_add_members(uuid, uuid[]) from public, anon;
grant execute on function public.chat_add_members(uuid, uuid[]) to authenticated;

create or replace function public.chat_mark_read(p_room uuid) returns void
language sql security definer set search_path = public as $$
  update public.chat_members set last_read_at = now() where room_id = p_room and user_id = auth.uid() and public.chat_active();
$$;
revoke all on function public.chat_mark_read(uuid) from public, anon;
grant execute on function public.chat_mark_read(uuid) to authenticated;

-- Salon des messages automatiques (tâches planifiées, alertes) : conservés, lisibles par tous les collaborateurs, jamais écrits à la main.
create or replace function public.chat_ensure_auto() returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not public.chat_active() then raise exception 'Accès refusé'; end if;
  select id into rid from public.chat_rooms where kind = 'auto';
  if rid is null then
    insert into public.chat_rooms (kind, name) values ('auto', 'Annonces automatiques') on conflict do nothing;
    select id into rid from public.chat_rooms where kind = 'auto';
  end if;
  insert into public.chat_members (room_id, user_id) values (rid, auth.uid()) on conflict do nothing;
  return rid;
end $$;
revoke all on function public.chat_ensure_auto() from public, anon;
grant execute on function public.chat_ensure_auto() to authenticated;

-- Liste des discussions avec dernier message et nombre de messages non lus.
create or replace function public.chat_summary() returns table (
  room_id uuid, kind text, name text, other_id uuid, last_message_at timestamptz,
  last_body text, last_sender text, last_sender_id uuid, unread int, members int)
language sql stable security definer set search_path = public as $$
  select r.id, r.kind,
    case when r.kind = 'direct' then (select coalesce(nullif(a.full_name, ''), a.email) from public.chat_members m2 join public.admins a on a.user_id = m2.user_id where m2.room_id = r.id and m2.user_id <> auth.uid() limit 1) else r.name end,
    case when r.kind = 'direct' then (select m2.user_id from public.chat_members m2 where m2.room_id = r.id and m2.user_id <> auth.uid() limit 1) end,
    r.last_message_at, lm.body,
    case when lm.kind = 'auto' then 'Automatique' else coalesce(nullif(sa.full_name, ''), sa.email) end,
    lm.user_id,
    (select count(*)::int from public.chat_messages x where x.room_id = r.id and x.created_at > me.last_read_at and x.user_id is distinct from auth.uid()),
    (select count(*)::int from public.chat_members mc where mc.room_id = r.id)
  from public.chat_members me
  join public.chat_rooms r on r.id = me.room_id
  left join lateral (select body, kind, user_id from public.chat_messages x where x.room_id = r.id order by x.created_at desc limit 1) lm on true
  left join public.admins sa on sa.user_id = lm.user_id
  where me.user_id = auth.uid() and public.chat_active()
  order by r.last_message_at desc;
$$;
revoke all on function public.chat_summary() from public, anon;
grant execute on function public.chat_summary() to authenticated;
