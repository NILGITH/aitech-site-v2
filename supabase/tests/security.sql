-- Tests de sécurité de la base : échouent (exception) si une règle n'est plus respectée.

-- 1. Toute table du schéma public a la sécurité par ligne (RLS) activée.
do $$ declare t text; begin
  select string_agg(c.relname, ', ') into t from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if t is not null then raise exception 'Tables sans RLS : %', t; end if;
end $$;

-- 2. Seules les fonctions prévues peuvent être appelées sans connexion (anon) ; toute nouvelle fonction exposée doit être validée ici.
do $$ declare extra text; begin
  select string_agg(p.proname, ', ' order by p.proname) into extra
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef
     and has_function_privilege('anon', p.oid, 'execute')
     and p.proname not in ('has_perm','is_admin','_eff_perms','_postes','_proj_can','_proj_manage','_proj_staff','_proj_visible','_srv_ok',
                           'place_order','payment_lookup','payment_due','payment_options','payment_public_config','choose_plan','quote_public',
                           'register_event','enroll_training','peek_invite')
     and not exists (select 1 from unnest(p.proargnames) a where a = 'p_token');
  if extra is not null then raise exception 'Fonctions SECURITY DEFINER ouvertes à anon sans être prévues : %', extra; end if;
end $$;

-- 3. Toute fonction SECURITY DEFINER fixe son search_path (évite le détournement par un schéma tiers).
do $$ declare f text; begin
  select string_agg(p.proname, ', ') into f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if f is not null then raise exception 'SECURITY DEFINER sans search_path : %', f; end if;
end $$;

-- 4. Un visiteur anonyme n'a aucun droit via has_perm.
do $$ begin
  if public.has_perm('taches') then raise exception 'has_perm doit refuser un visiteur anonyme'; end if;
end $$;

-- 5. Aucune adresse de déploiement n'est codée en dur dans les fonctions.
do $$ declare f text; begin
  select string_agg(p.proname, ', ') into f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosrc ~* 'vercel\.app';
  if f is not null then raise exception 'URL de déploiement codée en dur dans : %', f; end if;
end $$;
