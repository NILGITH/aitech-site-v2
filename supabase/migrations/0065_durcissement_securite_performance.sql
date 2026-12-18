-- 0065 : durcissement sécurité + performance (audit du 18/12/2026). Rejouable sans risque.

-- 1) Adresse publique de l'application, lue par la base (appel de /api/infra/flush) au lieu d'être écrite en dur.
--    À renseigner par environnement :  insert into site_settings (key, value) values ('app_url', '"https://mon-domaine.ci"') on conflict (key) do update set value = excluded.value;
create or replace function public.app_base_url() returns text language sql stable security definer set search_path = public as $$
  select nullif(rtrim(value #>> '{}', '/'), '') from site_settings where key = 'app_url'
$$;

do $$
declare r record; def text; lit text := '''https://aitech-site-v2-rho.vercel.app/api/infra/flush''';
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) like '%aitech-site-v2-rho.vercel.app%' loop
    def := replace(pg_get_functiondef(r.oid), lit, $q$coalesce(public.app_base_url(), '') || '/api/infra/flush'$q$);
    execute def;
  end loop;
end $$;

-- 2) Chemin de recherche figé sur les fonctions qui n'en avaient pas.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f'
             and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c where c like 'search_path=%') loop
    execute format('alter function %s set search_path = public, pg_temp', r.sig);
  end loop;
end $$;

-- 3) Droits d'appel : seules les fonctions réellement publiques restent appelables sans connexion.
--    Sont publiques : celles qui exigent un jeton serveur (p_token), les parcours visiteur (commande, inscription, paiement, devis public,
--    invitation) et les fonctions d'aide utilisées par les règles de sécurité. Tout le reste exige une session connectée.
do $$
declare r record;
  keep text[] := array['has_perm','is_admin','_eff_perms','_postes','_proj_can','_proj_manage','_proj_staff','_proj_visible','_srv_ok',
    'place_order','payment_lookup','payment_due','payment_options','payment_public_config','choose_plan','quote_public',
    'register_event','enroll_training','peek_invite'];
begin
  for r in select p.oid::regprocedure as sig, p.proname as name, pg_get_function_identity_arguments(p.oid) as args
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' loop
    if r.name = any (keep) or r.args like '%p_token%' then
      continue;
    end if;
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated, service_role', r.sig);
  end loop;
end $$;
-- Les futures fonctions ne sont plus ouvertes aux visiteurs par défaut : accorder explicitement `to anon` quand c'est voulu.
alter default privileges in schema public revoke execute on functions from public, anon;

-- 4) Règles de sécurité par ligne : auth.uid() calculé une seule fois par requête (et non par ligne).
do $$
declare p record; q text; w text; stmt text;
begin
  for p in select schemaname, tablename, policyname, qual, with_check from pg_policies
           where schemaname = 'public' and (coalesce(qual,'') ~ 'auth\.(uid|role|jwt)\(\)' or coalesce(with_check,'') ~ 'auth\.(uid|role|jwt)\(\)') loop
    q := p.qual; w := p.with_check;
    if q is not null and q !~* 'select\s+auth\.' then q := regexp_replace(q, 'auth\.(uid|role|jwt)\(\)', '(select auth.\1())', 'g'); end if;
    if w is not null and w !~* 'select\s+auth\.' then w := regexp_replace(w, 'auth\.(uid|role|jwt)\(\)', '(select auth.\1())', 'g'); end if;
    if q is distinct from p.qual or w is distinct from p.with_check then
      stmt := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
      if q is not null then stmt := stmt || ' using (' || q || ')'; end if;
      if w is not null then stmt := stmt || ' with check (' || w || ')'; end if;
      execute stmt;
    end if;
  end loop;
end $$;

-- 5) Index manquants sur les clés étrangères.
do $$
declare f record; idxname text;
begin
  for f in
    select c.conrelid::regclass as tbl, c.conrelid as relid, c.conkey as cols,
           (select string_agg(a.attname, '_' order by k.ord) from unnest(c.conkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as colnames,
           (select string_agg(quote_ident(a.attname), ', ' order by k.ord) from unnest(c.conkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as collist
    from pg_constraint c join pg_namespace n on n.oid = c.connamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey)
  loop
    idxname := left('idx_' || replace(f.tbl::text, 'public.', '') || '_' || f.colnames, 60);
    execute format('create index if not exists %I on %s (%s)', idxname, f.tbl, f.collist);
  end loop;
end $$;

-- 6) Ancien portail « it_* » (remplacé par infra_*) : plus aucun appel visiteur. Les données restent, rien n'est supprimé.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and (p.proname like 'it\_%' or p.proname like '\_it\_%') loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

comment on table public.infra_otp is 'Codes de connexion du portail : aucune règle volontairement (RLS active, accès uniquement par les fonctions infra_otp_*).';
