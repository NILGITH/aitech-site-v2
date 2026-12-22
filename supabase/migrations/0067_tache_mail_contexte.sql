-- Contenu du mail d'origine d'une tâche créée depuis la boîte mail (expéditeur, objet, extrait),
-- pour rédiger la réponse par courrier directement depuis la tâche.
alter table public.task_instances add column if not exists mail_context jsonb;
