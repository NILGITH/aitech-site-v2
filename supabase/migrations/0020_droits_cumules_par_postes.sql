-- Droits effectifs = profil de la personne + profils liés à chacun de ses postes.
create or replace function public._eff_perms(p_user uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}'::text[]) from (
    select unnest(r.permissions) x from admins a join roles r on r.id = a.role_id where a.user_id = p_user and a.active
    union
    select unnest(r2.permissions) from admins a2 join roles r2 on r2.poste = any(coalesce(public._postes(a2.user_id), '{}'::text[])) where a2.user_id = p_user and a2.active
  ) s;
$$;

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select '*' = any(public._eff_perms(auth.uid())) or p = any(public._eff_perms(auth.uid()));
$$;

create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('user_id', a.user_id, 'email', coalesce(a.email, u.email), 'full_name', a.full_name, 'role', r.name, 'permissions', to_jsonb(public._eff_perms(a.user_id)), 'active', a.active,
    'poste', (public._postes(a.user_id))[1], 'postes', to_jsonb(coalesce(public._postes(a.user_id), '{}'::text[])), 'phone', a.phone)
  from admins a left join roles r on r.id = a.role_id left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
$$;
