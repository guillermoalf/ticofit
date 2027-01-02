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
