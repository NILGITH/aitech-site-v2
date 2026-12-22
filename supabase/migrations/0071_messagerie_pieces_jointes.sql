-- Messagerie interne : pièces jointes et messages vocaux (stockage privé, accès réservé aux membres de la discussion).

alter table public.chat_messages add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.chat_messages drop constraint if exists chat_messages_body_check;
alter table public.chat_messages drop constraint if exists chat_messages_body_len;
alter table public.chat_messages add constraint chat_messages_body_len check (char_length(body) <= 4000);
alter table public.chat_messages drop constraint if exists chat_messages_content_required;
alter table public.chat_messages add constraint chat_messages_content_required
  check (char_length(body) > 0 or jsonb_array_length(attachments) > 0);
alter table public.chat_messages drop constraint if exists chat_messages_attachments_array;
alter table public.chat_messages add constraint chat_messages_attachments_array
  check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 5);

-- Une pièce jointe doit être rangée dans le dossier de la discussion.
drop policy if exists "chat_messages ecrire" on public.chat_messages;
create policy "chat_messages ecrire" on public.chat_messages for insert to authenticated
  with check (public.chat_member(room_id) and user_id = auth.uid() and kind = 'text'
    and exists (select 1 from public.chat_rooms r where r.id = room_id and r.kind <> 'auto')
    and (topic_id is null or exists (select 1 from public.chat_topics t where t.id = topic_id and t.room_id = chat_messages.room_id))
    and (reply_to is null or exists (select 1 from public.chat_messages p where p.id = reply_to and p.room_id = chat_messages.room_id))
    and not exists (select 1 from jsonb_array_elements(attachments) a where coalesce(a->>'path', '') not like room_id::text || '/%'));

-- Stockage privé : lecture et dépôt réservés aux membres de la discussion (1er dossier du chemin = identifiant de la discussion).
create or replace function public.chat_file_room(p_name text) returns uuid
language sql immutable set search_path = public as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_name, '/', 1)::uuid end;
$$;
revoke all on function public.chat_file_room(text) from public, anon;
grant execute on function public.chat_file_room(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('chat-files', 'chat-files', false, 26214400, array[
  'image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','text/csv','application/zip','application/x-zip-compressed',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-m4a','audio/aac']) on conflict (id) do nothing;
drop policy if exists "chat fichiers lecture" on storage.objects;
drop policy if exists "chat fichiers ajout" on storage.objects;
create policy "chat fichiers lecture" on storage.objects for select to authenticated
  using (bucket_id = 'chat-files' and public.chat_file_room(name) is not null and public.chat_member(public.chat_file_room(name)));
create policy "chat fichiers ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and public.chat_file_room(name) is not null and public.chat_member(public.chat_file_room(name)));

-- Aperçu de la liste : on indique la pièce jointe ou le message vocal quand il n'y a pas de texte.
create or replace function public.chat_summary() returns table (
  room_id uuid, kind text, name text, other_id uuid, last_message_at timestamptz,
  last_body text, last_sender text, last_sender_id uuid, unread int, members int)
language sql stable security definer set search_path = public as $$
  select r.id, r.kind,
    case when r.kind = 'direct' then (select coalesce(nullif(a.full_name, ''), a.email) from public.chat_members m2 join public.admins a on a.user_id = m2.user_id where m2.room_id = r.id and m2.user_id <> auth.uid() limit 1) else r.name end,
    case when r.kind = 'direct' then (select m2.user_id from public.chat_members m2 where m2.room_id = r.id and m2.user_id <> auth.uid() limit 1) end,
    r.last_message_at,
    case when lm.body <> '' then lm.body
         when lm.attachments->0->>'voice' = 'true' then '🎤 Message vocal'
         when lm.attachments is not null and jsonb_array_length(lm.attachments) > 0 then '📎 ' || coalesce(lm.attachments->0->>'name', 'Pièce jointe')
         else lm.body end,
    case when lm.kind = 'auto' then 'Automatique' else coalesce(nullif(sa.full_name, ''), sa.email) end,
    lm.user_id,
    (select count(*)::int from public.chat_messages x where x.room_id = r.id and x.created_at > me.last_read_at and x.user_id is distinct from auth.uid()),
    (select count(*)::int from public.chat_members mc where mc.room_id = r.id)
  from public.chat_members me
  join public.chat_rooms r on r.id = me.room_id
  left join lateral (select body, kind, user_id, attachments from public.chat_messages x where x.room_id = r.id order by x.created_at desc limit 1) lm on true
  left join public.admins sa on sa.user_id = lm.user_id
  where me.user_id = auth.uid() and public.chat_active()
  order by r.last_message_at desc;
$$;
revoke all on function public.chat_summary() from public, anon;
grant execute on function public.chat_summary() to authenticated;
