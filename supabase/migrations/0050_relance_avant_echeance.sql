-- Rappel avant échéance : une tâche est créée 7 jours avant la date de paiement d'une facture non soldée.
create or replace function public.auto_tasks_daily() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; wk text := to_char(current_date, 'IYYY-IW');
begin
  for r in select * from acc_invoice_balances where status = 'emise' and days_late > 0 and remaining > 0 loop
    n := n + _auto_task(array['admin'], 'facture_relance', r.id, 'ir:' || r.id || ':' || wk, 'Relancer le règlement · facture ' || coalesce(r.number, '') || ' · ' || coalesce(r.client_name, ''),
      'Impayé de ' || to_char(r.remaining, 'FM999G999G999G999') || ' FCFA, en retard de ' || r.days_late || ' jours.', current_date, 'Client relancé et réponse notée (Gestion › Recouvrement)', case when r.days_late > 30 then 'haute' else 'normale' end);
  end loop;
  for r in select * from quotes where status = 'envoye' and kind = 'devis' and coalesce(sent_at, created_at) < now() - interval '7 days' and not archived loop
    n := n + _auto_task(array['commercial', 'resp_com'], 'devis_relance', r.id, 'qw:' || r.id || ':' || wk, 'Devis sans réponse · ' || coalesce(r.number, '') || ' · ' || coalesce(r.client_name, ''),
      'Envoyé depuis plus de 7 jours : relancer le client.', current_date, 'Réponse du client obtenue');
  end loop;
  for r in select * from acc_invoice_balances where status = 'emise' and remaining > 0 and due_on is not null and due_on >= current_date and due_on <= current_date + 7 loop
    n := n + _auto_task(array['admin'], 'facture_echeance', r.id, 'ie:' || r.id || ':' || r.due_on, 'Prévenir le client : échéance à venir · facture ' || coalesce(r.number, '') || ' · ' || coalesce(r.client_name, ''),
      'Paiement de ' || to_char(r.remaining, 'FM999G999G999G999') || ' FCFA attendu le ' || to_char(r.due_on, 'DD/MM/YYYY') || '. Envoyer un rappel courtois avant la date.', current_date, 'Client prévenu (courrier de rappel validé et envoyé)');
  end loop;
  return n;
end $$;
revoke execute on function public.auto_tasks_daily() from public, anon, authenticated;
