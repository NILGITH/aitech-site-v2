-- Bulletins de salaire : rubriques libres (gains et retenues) et note
alter table public.hr_payslips add column if not exists lines jsonb not null default '[]'::jsonb;
alter table public.hr_payslips add column if not exists notes text;
