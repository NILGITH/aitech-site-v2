-- 1) Un devis ou une proforma dont la demande est terminée ou archivée peut être supprimé (sur mot de passe côté application)
--    et être marqué « transformé » / « facturé » : seuls les changements de contenu restent verrouillés.
create or replace function public.quotes_lock_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare rid uuid; closed boolean;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' and new.archived and not old.archived and (to_jsonb(new) - 'archived' - 'updated_at') = (to_jsonb(old) - 'archived' - 'updated_at') then return new; end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'converted_to' - 'status' - 'accepted_at' - 'updated_at') = (to_jsonb(old) - 'converted_to' - 'status' - 'accepted_at' - 'updated_at') then return new; end if;
  rid := coalesce(old.request_id, new.request_id);
  select (status in ('done', 'archived')) into closed from quote_requests where id = rid;
  if coalesce(closed, false) then raise exception 'request_closed'; end if;
  return coalesce(new, old);
end $$;

-- 2) Rattrape les documents déjà facturés qui sont restés dans la liste des devis et proformas.
update public.quotes q set converted_to = 'facture', status = 'accepte', accepted_at = coalesce(accepted_at, now())
where q.converted_to is null and exists (select 1 from public.acc_invoices i where i.quote_id = q.id and i.status <> 'annulee');
