-- PRUEBA de la migración 0045 (vacaciones y saldos iniciales). NO guarda nada.
-- Migración probada: sha256 eb621f9e8417af4d869ca2d82eab5da76647d07fe9ea85d78261a106334cca5b
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.
do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0045: vacations and what each person brings from before the system (Guillermo, 2027-01-01).
-- Run in the Supabase SQL editor after supabase/dry-runs/0045_dry_run.sql passes.
--
--   * Opening balance: the vacation days a person had on a date. From the next day on,
--     days add up by themselves; with no opening balance they count from the hire date.
--   * Vacations have a first and a last day; every calendar day counts. Only days after
--     the opening date are subtracted (earlier ones are already in the balance).
--   * aguinaldo_opening: gross earned since 1 December outside the system; counts only
--     in the aguinaldo year it was written in.
--
-- No vacation has been saved yet. Idempotent.

-- 1. Columns ------------------------------------------------------------------------------
alter table public.staff_employment
  add column if not exists vacation_opening_days  numeric(5, 1),
  add column if not exists vacation_opening_date  date,
  add column if not exists aguinaldo_opening      numeric(12, 2),
  add column if not exists aguinaldo_opening_from date;
alter table public.staff_employment drop constraint if exists staff_employment_opening_check;
alter table public.staff_employment add constraint staff_employment_opening_check check (
  (vacation_opening_days is null) = (vacation_opening_date is null)
  and (vacation_opening_days is null or vacation_opening_days between -60 and 200)
  and (aguinaldo_opening is null) = (aguinaldo_opening_from is null)
  and (aguinaldo_opening is null or aguinaldo_opening >= 0)
);

alter table public.staff_vacations add column if not exists end_date date;
update public.staff_vacations set end_date = start_date + greatest(ceil(days)::integer, 1) - 1 where end_date is null;
alter table public.staff_vacations alter column end_date set not null;
alter table public.staff_vacations drop constraint if exists staff_vacations_range_check;
alter table public.staff_vacations add constraint staff_vacations_range_check check (end_date >= start_date);

-- 2. First day of the current aguinaldo year (1 December) --------------------------------------
create or replace function public.aguinaldo_year_start()
returns date
language sql
stable
set search_path = public
as $$
  select make_date(extract(year from public.today_cr())::integer
    - case when extract(month from public.today_cr()) = 12 then 0 else 1 end, 12, 1);
$$;

-- 3. Payroll data: now with the aguinaldo's opening amount (kept when the key is missing) -----------
create or replace function public.employment_save(p_staff_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_opening numeric := nullif(p_data ->> 'aguinaldo_opening', '')::numeric;
begin
  if not public.payroll_can_see(p_staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  insert into public.staff_employment as e
    (staff_id, cedula, job_title, hire_date, end_date, iban, pay_type, rate, children, spouse_credit)
  values (
    p_staff_id,
    nullif(btrim(coalesce(p_data ->> 'cedula', '')), ''),
    nullif(btrim(coalesce(p_data ->> 'job_title', '')), ''),
    nullif(p_data ->> 'hire_date', '')::date,
    nullif(p_data ->> 'end_date', '')::date,
    nullif(upper(replace(coalesce(p_data ->> 'iban', ''), ' ', '')), ''),
    coalesce(nullif(p_data ->> 'pay_type', ''), 'monthly'),
    nullif(p_data ->> 'rate', '')::numeric,
    coalesce(nullif(p_data ->> 'children', '')::smallint, 0),
    coalesce((p_data ->> 'spouse_credit')::boolean, false)
  )
  on conflict (staff_id) do update set
    cedula = excluded.cedula, job_title = excluded.job_title, hire_date = excluded.hire_date,
    end_date = excluded.end_date, iban = excluded.iban, pay_type = excluded.pay_type, rate = excluded.rate,
    children = excluded.children, spouse_credit = excluded.spouse_credit;
  if p_data ? 'aguinaldo_opening' then
    update public.staff_employment e
    set aguinaldo_opening = v_opening,
        aguinaldo_opening_from = case when v_opening is null then null else public.aguinaldo_year_start() end
    where e.staff_id = p_staff_id;
  end if;
end;
$$;

-- 4. Opening balance: days and date, or neither ------------------------------------------------------
create or replace function public.vacation_opening_set(p_staff_id uuid, p_days numeric, p_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.payroll_can_see(p_staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_date > public.today_cr() then
    raise exception 'OPENING_IN_FUTURE' using errcode = '22023';
  end if;
  if exists (select 1 from public.staff_employment e where e.staff_id = p_staff_id and e.hire_date > p_date) then
    raise exception 'OPENING_BEFORE_HIRE' using errcode = '22023';
  end if;
  insert into public.staff_employment as e (staff_id, vacation_opening_days, vacation_opening_date)
  values (p_staff_id, p_days, p_date)
  on conflict (staff_id) do update set
    vacation_opening_days = excluded.vacation_opening_days, vacation_opening_date = excluded.vacation_opening_date;
end;
$$;

-- 5. Vacations from one day to another --------------------------------------------------------------------
drop function if exists public.vacation_save(uuid, date, numeric, text);
create or replace function public.vacation_save(p_staff_id uuid, p_start date, p_end date, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if not public.payroll_can_see(p_staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start >= 60 then
    raise exception 'BAD_VACATION' using errcode = '22023';
  end if;
  -- Two saves at once for the same person wait for each other.
  perform 1 from public.staff st where st.id = p_staff_id for update;
  if exists (select 1 from public.staff_vacations v
             where v.staff_id = p_staff_id and v.start_date <= p_end and v.end_date >= p_start) then
    raise exception 'VACATION_OVERLAP' using errcode = '23505';
  end if;
  insert into public.staff_vacations (staff_id, start_date, end_date, days, note)
  values (p_staff_id, p_start, p_end, p_end - p_start + 1, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- 6. People: aguinaldo and vacations with what they bring ----------------------------------------------------
drop function if exists public.payroll_people();
create function public.payroll_people()
returns table (staff_id uuid, full_name text, active boolean, job_title text, hire_date date, pay_type text, rate numeric,
  has_iban boolean, aguinaldo_from date, aguinaldo_to date, aguinaldo numeric, vacation_accrued numeric, vacation_taken numeric,
  vacation_opening_days numeric, vacation_opening_date date, aguinaldo_opening numeric)
language plpgsql
stable security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_today date := public.today_cr();
  v_from  date := public.aguinaldo_year_start();
  v_days  numeric;
begin
  perform public.payroll_require();
  select (value #>> '{}')::numeric into v_days from public.payroll_rates
  where key = 'vacation_days_per_50_weeks' and value <> 'null';
  return query
  select st.id, st.full_name, st.active, em.job_title, em.hire_date, em.pay_type, em.rate, em.iban is not null,
         v_from, (v_from + interval '1 year - 1 day')::date,
         round((coalesce((
           select sum(pl.gross) from public.payroll_lines pl
           join public.payroll_runs pr on pr.id = pl.run_id
           where pl.staff_id = st.id and pr.status in ('approved', 'paid')
             and pr.period_end between v_from and (v_from + interval '1 year - 1 day')::date), 0)
           + case when em.aguinaldo_opening_from = v_from then em.aguinaldo_opening else 0 end) / 12, 2),
         case when v_days is null or coalesce(em.vacation_opening_date, em.hire_date) is null then null
              else coalesce(em.vacation_opening_days, 0)
                + round(v_days * greatest(0, least(v_today, em.end_date) - coalesce(em.vacation_opening_date, em.hire_date)) / 7.0 / 50, 1) end,
         coalesce((
           select sum(v.end_date - greatest(v.start_date, em.vacation_opening_date + 1) + 1)
           from public.staff_vacations v
           where v.staff_id = st.id and (em.vacation_opening_date is null or v.end_date > em.vacation_opening_date)), 0)::numeric,
         em.vacation_opening_days, em.vacation_opening_date,
         case when em.aguinaldo_opening_from = v_from then em.aguinaldo_opening end
  from public.staff st
  left join public.staff_employment em on em.staff_id = st.id
  where public.payroll_can_see(st.id)
  order by st.active desc, st.full_name;
end;
$$;

-- 7. Grants -----------------------------------------------------------------------------------------------------
revoke execute on function
  public.aguinaldo_year_start(), public.vacation_opening_set(uuid, numeric, date),
  public.vacation_save(uuid, date, date, text), public.payroll_people()
from public, anon, authenticated;
grant execute on function
  public.vacation_opening_set(uuid, numeric, date), public.vacation_save(uuid, date, date, text), public.payroll_people()
to authenticated;

$mig$;
execute $mig$
-- 0045: vacations and what each person brings from before the system (Guillermo, 2027-01-01).
-- Run in the Supabase SQL editor after supabase/dry-runs/0045_dry_run.sql passes.
--
--   * Opening balance: the vacation days a person had on a date. From the next day on,
--     days add up by themselves; with no opening balance they count from the hire date.
--   * Vacations have a first and a last day; every calendar day counts. Only days after
--     the opening date are subtracted (earlier ones are already in the balance).
--   * aguinaldo_opening: gross earned since 1 December outside the system; counts only
--     in the aguinaldo year it was written in.
--
-- No vacation has been saved yet. Idempotent.

-- 1. Columns ------------------------------------------------------------------------------
alter table public.staff_employment
  add column if not exists vacation_opening_days  numeric(5, 1),
  add column if not exists vacation_opening_date  date,
  add column if not exists aguinaldo_opening      numeric(12, 2),
  add column if not exists aguinaldo_opening_from date;
alter table public.staff_employment drop constraint if exists staff_employment_opening_check;
alter table public.staff_employment add constraint staff_employment_opening_check check (
  (vacation_opening_days is null) = (vacation_opening_date is null)
  and (vacation_opening_days is null or vacation_opening_days between -60 and 200)
  and (aguinaldo_opening is null) = (aguinaldo_opening_from is null)
  and (aguinaldo_opening is null or aguinaldo_opening >= 0)
);

alter table public.staff_vacations add column if not exists end_date date;
update public.staff_vacations set end_date = start_date + greatest(ceil(days)::integer, 1) - 1 where end_date is null;
alter table public.staff_vacations alter column end_date set not null;
alter table public.staff_vacations drop constraint if exists staff_vacations_range_check;
alter table public.staff_vacations add constraint staff_vacations_range_check check (end_date >= start_date);

-- 2. First day of the current aguinaldo year (1 December) --------------------------------------
create or replace function public.aguinaldo_year_start()
returns date
language sql
stable
set search_path = public
as $$
  select make_date(extract(year from public.today_cr())::integer
    - case when extract(month from public.today_cr()) = 12 then 0 else 1 end, 12, 1);
$$;

-- 3. Payroll data: now with the aguinaldo's opening amount (kept when the key is missing) -----------
create or replace function public.employment_save(p_staff_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_opening numeric := nullif(p_data ->> 'aguinaldo_opening', '')::numeric;
begin
  if not public.payroll_can_see(p_staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  insert into public.staff_employment as e
    (staff_id, cedula, job_title, hire_date, end_date, iban, pay_type, rate, children, spouse_credit)
  values (
    p_staff_id,
    nullif(btrim(coalesce(p_data ->> 'cedula', '')), ''),
    nullif(btrim(coalesce(p_data ->> 'job_title', '')), ''),
    nullif(p_data ->> 'hire_date', '')::date,
    nullif(p_data ->> 'end_date', '')::date,
    nullif(upper(replace(coalesce(p_data ->> 'iban', ''), ' ', '')), ''),
    coalesce(nullif(p_data ->> 'pay_type', ''), 'monthly'),
    nullif(p_data ->> 'rate', '')::numeric,
    coalesce(nullif(p_data ->> 'children', '')::smallint, 0),
    coalesce((p_data ->> 'spouse_credit')::boolean, false)
  )
  on conflict (staff_id) do update set
    cedula = excluded.cedula, job_title = excluded.job_title, hire_date = excluded.hire_date,
    end_date = excluded.end_date, iban = excluded.iban, pay_type = excluded.pay_type, rate = excluded.rate,
    children = excluded.children, spouse_credit = excluded.spouse_credit;
  if p_data ? 'aguinaldo_opening' then
    update public.staff_employment e
    set aguinaldo_opening = v_opening,
        aguinaldo_opening_from = case when v_opening is null then null else public.aguinaldo_year_start() end
    where e.staff_id = p_staff_id;
  end if;
end;
$$;

-- 4. Opening balance: days and date, or neither ------------------------------------------------------
create or replace function public.vacation_opening_set(p_staff_id uuid, p_days numeric, p_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.payroll_can_see(p_staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_date > public.today_cr() then
    raise exception 'OPENING_IN_FUTURE' using errcode = '22023';
  end if;
  if exists (select 1 from public.staff_employment e where e.staff_id = p_staff_id and e.hire_date > p_date) then
    raise exception 'OPENING_BEFORE_HIRE' using errcode = '22023';
  end if;
  insert into public.staff_employment as e (staff_id, vacation_opening_days, vacation_opening_date)
  values (p_staff_id, p_days, p_date)
  on conflict (staff_id) do update set
    vacation_opening_days = excluded.vacation_opening_days, vacation_opening_date = excluded.vacation_opening_date;
end;
$$;

-- 5. Vacations from one day to another --------------------------------------------------------------------
drop function if exists public.vacation_save(uuid, date, numeric, text);
create or replace function public.vacation_save(p_staff_id uuid, p_start date, p_end date, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if not public.payroll_can_see(p_staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start >= 60 then
    raise exception 'BAD_VACATION' using errcode = '22023';
  end if;
  -- Two saves at once for the same person wait for each other.
  perform 1 from public.staff st where st.id = p_staff_id for update;
  if exists (select 1 from public.staff_vacations v
             where v.staff_id = p_staff_id and v.start_date <= p_end and v.end_date >= p_start) then
    raise exception 'VACATION_OVERLAP' using errcode = '23505';
  end if;
  insert into public.staff_vacations (staff_id, start_date, end_date, days, note)
  values (p_staff_id, p_start, p_end, p_end - p_start + 1, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- 6. People: aguinaldo and vacations with what they bring ----------------------------------------------------
drop function if exists public.payroll_people();
create function public.payroll_people()
returns table (staff_id uuid, full_name text, active boolean, job_title text, hire_date date, pay_type text, rate numeric,
  has_iban boolean, aguinaldo_from date, aguinaldo_to date, aguinaldo numeric, vacation_accrued numeric, vacation_taken numeric,
  vacation_opening_days numeric, vacation_opening_date date, aguinaldo_opening numeric)
language plpgsql
stable security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_today date := public.today_cr();
  v_from  date := public.aguinaldo_year_start();
  v_days  numeric;
begin
  perform public.payroll_require();
  select (value #>> '{}')::numeric into v_days from public.payroll_rates
  where key = 'vacation_days_per_50_weeks' and value <> 'null';
  return query
  select st.id, st.full_name, st.active, em.job_title, em.hire_date, em.pay_type, em.rate, em.iban is not null,
         v_from, (v_from + interval '1 year - 1 day')::date,
         round((coalesce((
           select sum(pl.gross) from public.payroll_lines pl
           join public.payroll_runs pr on pr.id = pl.run_id
           where pl.staff_id = st.id and pr.status in ('approved', 'paid')
             and pr.period_end between v_from and (v_from + interval '1 year - 1 day')::date), 0)
           + case when em.aguinaldo_opening_from = v_from then em.aguinaldo_opening else 0 end) / 12, 2),
         case when v_days is null or coalesce(em.vacation_opening_date, em.hire_date) is null then null
              else coalesce(em.vacation_opening_days, 0)
                + round(v_days * greatest(0, least(v_today, em.end_date) - coalesce(em.vacation_opening_date, em.hire_date)) / 7.0 / 50, 1) end,
         coalesce((
           select sum(v.end_date - greatest(v.start_date, em.vacation_opening_date + 1) + 1)
           from public.staff_vacations v
           where v.staff_id = st.id and (em.vacation_opening_date is null or v.end_date > em.vacation_opening_date)), 0)::numeric,
         em.vacation_opening_days, em.vacation_opening_date,
         case when em.aguinaldo_opening_from = v_from then em.aguinaldo_opening end
  from public.staff st
  left join public.staff_employment em on em.staff_id = st.id
  where public.payroll_can_see(st.id)
  order by st.active desc, st.full_name;
end;
$$;

-- 7. Grants -----------------------------------------------------------------------------------------------------
revoke execute on function
  public.aguinaldo_year_start(), public.vacation_opening_set(uuid, numeric, date),
  public.vacation_save(uuid, date, date, text), public.payroll_people()
from public, anon, authenticated;
grant execute on function
  public.vacation_opening_set(uuid, numeric, date), public.vacation_save(uuid, date, date, text), public.payroll_people()
to authenticated;

$mig$;
execute $tests$
create function public.dryrun_check(p_name text, p_sql text, p_expected text) returns text
language plpgsql as $c$
declare n integer; got text;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    raise exception 'ok:%', n;
  exception when others then got := sqlerrm;
  end;
  if got like p_expected then return null; end if;
  return p_name || ' => ' || got;
end $c$;
grant execute on function public.dryrun_check(text, text, text) to anon, authenticated;
create function public.dryrun_value(p_sql text) returns text language plpgsql as $v$
declare r text; begin execute p_sql into r; return r; end $v$;
grant execute on function public.dryrun_value(text) to anon, authenticated;



do $t$
declare a uuid; b uuid; f text[] := '{}'; desk_id uuid; r1 uuid; p record; t date := public.today_cr(); y date := public.aguinaldo_year_start(); 
begin
  select id into desk_id from public.profiles where role::text = 'admin' and authorized limit 1;
  insert into public.staff (full_name, role_id) values ('DEMO Uno', 'owner') returning id into a;
  insert into public.staff (full_name, role_id) values ('DEMO Dos', 'coach') returning id into b;
  insert into public.staff_sedes (staff_id, sede_id) select x, s.id from unnest(array[a, b]) x, public.sedes s on conflict do nothing;
  insert into public.staff_sessions (token_hash, staff_id, desk_id, expires_at) values
    (encode(extensions.digest('dry-a','sha256'),'hex'), a, desk_id, now() + interval '5 minutes'),
    (encode(extensions.digest('dry-b','sha256'),'hex'), b, desk_id, now() + interval '5 minutes');
  perform set_config('request.jwt.claims', json_build_object('sub', desk_id, 'role', 'authenticated')::text, true);
  -- A coach cannot
  perform set_config('request.headers', '{"x-staff-token":"dry-b"}', true);
  execute 'set local role authenticated';
  f := f || public.dryrun_check('coach opening', format($q$select public.vacation_opening_set(%L, 5, '2026-12-01')$q$, b), '%NOT_ALLOWED%');
  f := f || public.dryrun_check('coach vacation', format($q$select public.vacation_save(%L, '2026-12-01', '2026-12-02', '')$q$, b), '%NOT_ALLOWED%');
  f := f || public.dryrun_check('coach people', 'select * from public.payroll_people()', '%NOT_ALLOWED%');
  -- The owner
  perform set_config('request.headers', '{"x-staff-token":"dry-a"}', true);
  f := f || public.dryrun_check('helper closed', 'select public.aguinaldo_year_start()', '%permission denied%');
  -- With no hire date: unknown; with it: from the hire date (350 days = 50 weeks = 14)
  select * into p from public.payroll_people() where staff_id = b;
  if p.vacation_accrued is not null then f := f || 'no hire'::text; end if;
  perform public.employment_save(b, jsonb_build_object('rate', '600000', 'hire_date', t - 350));
  select * into p from public.payroll_people() where staff_id = b;
  if p.vacation_accrued <> 14 then f := f || ('hire ' || p.vacation_accrued); end if;
  -- Opening: 8 days, 100 days ago → 8 + 4
  perform public.vacation_opening_set(b, 8, t - 100);
  select * into p from public.payroll_people() where staff_id = b;
  if (p.vacation_accrued, p.vacation_opening_days, p.vacation_opening_date) is distinct from (12.0, 8.0, t - 100) then f := f || ('opening ' || p::text); end if;
  f := f || public.dryrun_check('opening future', format('select public.vacation_opening_set(%L, 5, %L)', b, t + 1), '%OPENING_IN_FUTURE%');
  f := f || public.dryrun_check('opening before hire', format('select public.vacation_opening_set(%L, 5, %L)', b, t - 400), '%OPENING_BEFORE_HIRE%');
  f := f || public.dryrun_check('opening half', format('select public.vacation_opening_set(%L, 5, null)', b), '%opening_check%');
  -- Before the opening: not subtracted. Across it: only the days after. Taken 7, planned 3.
  perform public.vacation_save(b, t - 200, t - 195, 'vieja');
  perform public.vacation_save(b, t - 102, t - 98, '');
  perform public.vacation_save(b, t - 50, t - 44, null);
  perform public.vacation_save(b, t + 10, t + 12, null);
  select * into p from public.payroll_people() where staff_id = b;
  if p.vacation_taken <> 2 + 7 + 3 then f := f || ('taken ' || p.vacation_taken); end if;
  f := f || public.dryrun_check('days', format('select 1 from public.staff_vacations where staff_id = %L and days = 7', b), 'ok:1');
  f := f || public.dryrun_check('overlap', format($q$select public.vacation_save(%L, %L, %L, '')$q$, b, t - 44, t - 40), '%VACATION_OVERLAP%');
  f := f || public.dryrun_check('backwards', format($q$select public.vacation_save(%L, %L, %L, '')$q$, b, t, t - 1), '%BAD_VACATION%');
  f := f || public.dryrun_check('too long', format($q$select public.vacation_save(%L, %L, %L, '')$q$, b, t + 20, t + 80), '%BAD_VACATION%');
  -- Clearing the opening goes back to the hire date
  perform public.vacation_opening_set(b, null, null);
  select * into p from public.payroll_people() where staff_id = b;
  if (p.vacation_accrued, p.vacation_taken) is distinct from (14.0, 21.0) then f := f || ('cleared ' || p::text); end if;
  -- Leaving stops the count
  perform public.employment_save(b, jsonb_build_object('rate', '600000', 'hire_date', t - 350, 'end_date', t - 175));
  select * into p from public.payroll_people() where staff_id = b;
  if p.vacation_accrued <> 7 then f := f || ('left ' || p.vacation_accrued); end if;
  -- Aguinaldo: (1.200.000 brought) / 12; kept when the key is missing; gone when empty
  perform public.employment_save(b, jsonb_build_object('rate', '600000', 'hire_date', t - 350, 'aguinaldo_opening', '1200000'));
  perform public.employment_save(b, jsonb_build_object('rate', '600000', 'hire_date', t - 350));
  select * into p from public.payroll_people() where staff_id = b;
  if (p.aguinaldo, p.aguinaldo_opening) is distinct from (100000.00, 1200000.00) then f := f || ('aguinaldo ' || p::text); end if;
  execute 'reset role';
  update public.staff_employment set aguinaldo_opening_from = y - interval '1 year' where staff_id = b;
  execute 'set local role authenticated';
  select * into p from public.payroll_people() where staff_id = b;
  if p.aguinaldo <> 0 or p.aguinaldo_opening is not null then f := f || 'aguinaldo old year'::text; end if;
  perform public.employment_save(b, jsonb_build_object('rate', '600000', 'aguinaldo_opening', ''));
  f := f || public.dryrun_check('aguinaldo cleared', format('select 1 from public.staff_employment where staff_id = %L and aguinaldo_opening is null and aguinaldo_opening_from is null', b), 'ok:1');
  f := f || public.dryrun_check('aguinaldo negative', format($q$select public.employment_save(%L, '{"aguinaldo_opening":"-1"}')$q$, b), '%opening_check%');
  -- Opening with no payroll data yet; delete
  perform public.vacation_opening_set(a, -2, t);
  select * into p from public.payroll_people() where staff_id = a;
  if p.vacation_accrued <> -2 then f := f || ('debt ' || p.vacation_accrued); end if;
  perform public.vacation_delete((select id from public.staff_vacations where staff_id = b and start_date = t + 10));
  f := f || public.dryrun_check('deleted', format('select 1 from public.staff_vacations where staff_id = %L', b), 'ok:3');
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon', format('select public.vacation_opening_set(%L, 1, %L)', b, t), '%permission denied%');
  f := f || public.dryrun_check('anon people', 'select * from public.payroll_people()', '%permission denied%');
  f := f || public.dryrun_check('anon save', format($q$select public.vacation_save(%L, %L, %L, '')$q$, b, t, t), '%permission denied%');
  execute 'reset role';
  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0045 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
