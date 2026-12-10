-- Invitations d'équipe : l'invitation porte le poste et le numéro WhatsApp, repris à la création du compte.
alter table public.staff_invites add column if not exists poste text check (poste in ('dg','technicien','devops','dev_web','dev_mobile','commercial'));
alter table public.staff_invites add column if not exists phone text;

create or replace function public.peek_invite(p_token text) returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('email', email, 'full_name', full_name, 'role', (select name from roles where id = role_id), 'poste', poste)
  from staff_invites where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and accepted_at is null and expires_at > now();
$$;
grant execute on function public.peek_invite(text) to anon, authenticated;

create or replace function public.invite_after_signup() returns trigger language plpgsql security definer set search_path = public as $$
declare i staff_invites%rowtype;
begin
  select * into i from staff_invites where lower(email) = lower(new.email) and accepted_at is null and claimed_at > now() - interval '15 minutes' order by created_at desc limit 1;
  if found then
    insert into admins (user_id, role_id, full_name, email, active, poste, phone) values (new.id, i.role_id, i.full_name, new.email, true, i.poste, i.phone)
    on conflict (user_id) do update set role_id = excluded.role_id, active = true, poste = coalesce(excluded.poste, admins.poste), phone = coalesce(excluded.phone, admins.phone);
    update staff_invites set accepted_at = now() where id = i.id;
  end if;
  return new;
end $$;
