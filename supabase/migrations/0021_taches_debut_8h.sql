-- Les tâches commencent à 8 h : les tâches types placées avant 8 h sont décalées.
update public.task_templates set time_slot = '08:00 – 08:15' where time_slot in ('07:30 – 08:00','07:45 – 08:00');
