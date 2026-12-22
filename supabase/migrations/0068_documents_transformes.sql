-- Un devis transformé en proforma, ou un devis / une proforma transformé en facture, n'apparaît plus que dans sa nouvelle liste.
alter table public.quotes add column if not exists converted_to text check (converted_to in ('devis', 'proforma', 'facture'));
create index if not exists idx_quotes_converted_to on public.quotes (converted_to);

-- Marque (ou rétablit) un document transformé. Le statut passe automatiquement à « accepté » lors d'une transformation.
-- Utilisable par la comptabilité (facturation) comme par les devis, sans leur ouvrir la modification des documents.
create or replace function public.quote_set_converted(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not (public.has_perm('devis') or public.has_perm('compta')) then raise exception 'forbidden'; end if;
  if p_to is not null and p_to not in ('devis', 'proforma', 'facture') then raise exception 'valeur inconnue'; end if;
  if p_to is null then
    update public.quotes set converted_to = null, updated_at = now() where id = p_id;
  else
    update public.quotes set converted_to = p_to, status = 'accepte', accepted_at = coalesce(accepted_at, now()), updated_at = now() where id = p_id;
  end if;
end $$;
revoke execute on function public.quote_set_converted(uuid, text) from public, anon;
grant execute on function public.quote_set_converted(uuid, text) to authenticated;
