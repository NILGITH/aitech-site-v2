-- Pièces jointes dans la conversation des tickets d'infogérance (client et technicien).
alter table public.infra_events add column if not exists files jsonb not null default '[]'::jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('infra-pj', 'infra-pj', true, 15728640, array[
  'image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','text/csv','application/zip','application/x-zip-compressed',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Dépôt autorisé uniquement dans le dossier d'un ticket existant ; aucune lecture/liste publique (accès par lien non devinable).
drop policy if exists "infra pj ajout" on storage.objects;
create policy "infra pj ajout" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'infra-pj' and exists (select 1 from public.infra_tickets t where t.id::text = (storage.foldername(name))[1]));

create or replace function public._infra_files_ok(p_files jsonb, p_ticket uuid) returns jsonb language plpgsql immutable as $$
declare f jsonb; out jsonb := '[]'::jsonb;
begin
  if p_files is null or jsonb_typeof(p_files) <> 'array' then return out; end if;
  for f in select * from jsonb_array_elements(p_files) loop
    exit when jsonb_array_length(out) >= 5;
    if jsonb_typeof(f->'path') = 'string' and (f->>'path') like (p_ticket::text || '/%') and length(f->>'path') < 300 and (f->>'path') !~ '\.\.' then
      out := out || jsonb_build_array(jsonb_build_object('name', left(coalesce(f->>'name', 'fichier'), 160), 'path', f->>'path', 'size', coalesce((f->>'size')::bigint, 0), 'type', left(coalesce(f->>'type', ''), 100)));
    end if;
  end loop;
  return out;
end $$;

create or replace function public.infra_comment_add_v2(p_token text, p_session text, p_id uuid, p_body text, p_files jsonb) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; t infra_tickets; fl jsonb;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return jsonb_build_object('ok', false, 'error', 'session'); end if;
  fl := _infra_files_ok(p_files, p_id);
  if length(p_body) > 3000 or (length(trim(coalesce(p_body, ''))) < 2 and jsonb_array_length(fl) = 0) then return jsonb_build_object('ok', false, 'error', 'invalide'); end if;
  select * into t from infra_tickets where id = p_id and ((s.client_id is not null and client_id = s.client_id) or (s.client_id is null and client_id is null and requester_phone = s.phone));
  if t.id is null then return jsonb_build_object('ok', false, 'error', 'introuvable'); end if;
  if t.status = 'cloture' then return jsonb_build_object('ok', false, 'error', 'cloture'); end if;
  insert into infra_events (ticket_id, kind, side, author, body, files) values (t.id, 'message', 'client', coalesce(s.name, t.requester_name), trim(coalesce(p_body, '')), fl);
  update infra_tickets set updated_at = now(), status = case when status = 'resolu' then 'en_cours' else status end, resolved_at = case when status = 'resolu' then null else resolved_at end where id = t.id;
  return jsonb_build_object('ok', true, 'number', t.number, 'subject', t.subject, 'assigned_to', t.assigned_to, 'files', jsonb_array_length(fl));
end $$;
revoke execute on function public.infra_comment_add_v2(text, text, uuid, text, jsonb) from public;
grant execute on function public.infra_comment_add_v2(text, text, uuid, text, jsonb) to anon, authenticated;

create or replace function public.infra_ticket_get(p_token text, p_session text, p_id uuid) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s infra_sessions; t infra_tickets; tech text;
begin
  if not _srv_ok(p_token) then raise exception 'forbidden'; end if;
  s := _infra_sess(p_session);
  if s.token_hash is null then return null; end if;
  select * into t from infra_tickets where id = p_id and ((s.client_id is not null and client_id = s.client_id) or (s.client_id is null and client_id is null and requester_phone = s.phone));
  if t.id is null then return null; end if;
  select full_name into tech from admins where user_id = t.assigned_to;
  return jsonb_build_object('ticket', jsonb_build_object('id', t.id, 'number', t.number, 'kind', t.kind, 'option_label', t.option_label, 'suboption_label', t.suboption_label, 'priority', t.priority, 'subject', t.subject, 'description', t.description, 'status', t.status,
    'created_at', t.created_at, 'resolution', t.resolution, 'requester_name', t.requester_name, 'technician', tech),
    'events', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'side', e.side, 'author', case when e.side = 'equipe' then 'AITECH' else e.author end, 'body', e.body, 'files', e.files, 'created_at', e.created_at) order by e.created_at)
      from infra_events e where e.ticket_id = t.id and not e.internal and e.kind in ('message', 'statut')), '[]'::jsonb));
end $$;
