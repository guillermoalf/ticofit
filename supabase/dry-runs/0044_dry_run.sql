-- PRUEBA de la migración 0044 (planilla quincenal). NO guarda nada.
-- Migración probada: sha256 738079010a4ac244ad5c4d32ab0dc53c79fb59d99d4f282120a65b5995e16358
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.
do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0044: payroll the way ticofit pays (Guillermo, 2026-12-30): everyone on payroll
-- with a fixed monthly salary, paid on the 15th and on the last day of the month.
-- Run in the Supabase SQL editor after supabase/dry-runs/0044_dry_run.sql passes.
--
--   * biweekly = calendar halves: 1–15 and 16–end of month (it was 14 days).
--   * A monthly salary counts in days of a 30-day month: a half is always 15 days,
--     fewer when the person starts or leaves inside it (staff_employment.end_date).
--   * Per line: unpaid days, sick leave (days 1–3: the employer pays half, which is
--     not salary and carries no deductions; from day 4 the CCSS pays), overtime at
--     time and a half (salary / 240) and holidays worked (one more day's pay).
--   * Income tax is monthly: the first half withholds half of the expected month,
--     the second half settles it. Brackets and credits are kept per year.
--   * Rates checked on 2026-12-30 (the accountant still confirms them):
--     CCSS worker 9.83 % (SEM 5.50 + IVM 4.33), Banco Popular 1 %, employer 26.83 %;
--     income tax from Decretos 45333-H (2026) and 46032-H (2027).
--
-- No payroll has been run yet, so no saved line changes meaning. Idempotent.

-- 1. Columns ------------------------------------------------------------------------------
alter table public.staff_employment
  add column if not exists end_date date,
  add column if not exists children smallint not null default 0,
  add column if not exists spouse_credit boolean not null default false;
alter table public.staff_employment drop constraint if exists staff_employment_dates_check;
alter table public.staff_employment add constraint staff_employment_dates_check
  check (end_date is null or hire_date is null or end_date >= hire_date);
alter table public.staff_employment drop constraint if exists staff_employment_children_check;
alter table public.staff_employment add constraint staff_employment_children_check check (children between 0 and 20);

alter table public.payroll_lines
  add column if not exists unpaid_days        numeric(4, 1) not null default 0,
  add column if not exists sick_days_employer numeric(4, 1) not null default 0,
  add column if not exists sick_days_ccss     numeric(4, 1) not null default 0,
  add column if not exists overtime_hours     numeric(6, 2) not null default 0,
  add column if not exists holiday_days       numeric(4, 1) not null default 0,
  add column if not exists sick_pay           numeric(12, 2) not null default 0;
alter table public.payroll_lines drop constraint if exists payroll_lines_days_check;
alter table public.payroll_lines add constraint payroll_lines_days_check check (
  unpaid_days between 0 and 31 and sick_days_employer between 0 and 3 and sick_days_ccss between 0 and 31
  and overtime_hours between 0 and 200 and holiday_days between 0 and 10);

-- 2. Income tax per year --------------------------------------------------------------------
create table if not exists public.payroll_tax_years (
  year             smallint primary key check (year between 2026 and 2100),
  brackets         jsonb not null check (public.payroll_brackets_valid(brackets)),
  child_credit     numeric(10, 2) not null default 0 check (child_credit >= 0),
  spouse_credit    numeric(10, 2) not null default 0 check (spouse_credit >= 0),
  updated_at       timestamptz not null default now(),
  updated_by_staff uuid references public.staff (id) on delete set null
);
comment on table public.payroll_tax_years is 'Monthly salary income tax of each year: brackets and credits.';
alter table public.payroll_tax_years enable row level security;
drop trigger if exists stamp_setting_audit on public.payroll_tax_years;
create trigger stamp_setting_audit before update on public.payroll_tax_years
  for each row execute function public.stamp_setting_audit();
drop policy if exists "payroll reads tax years" on public.payroll_tax_years;
create policy "payroll reads tax years" on public.payroll_tax_years for select to authenticated
  using ((select public.staff_can('payroll.manage')));
revoke all on public.payroll_tax_years from public, anon, authenticated;
grant select on public.payroll_tax_years to authenticated;
grant all on public.payroll_tax_years to service_role;

insert into public.payroll_tax_years (year, brackets, child_credit, spouse_credit) values
  (2026, '[{"from":0,"to":918000,"pct":0},{"from":918000,"to":1347000,"pct":10},{"from":1347000,"to":2364000,"pct":15},{"from":2364000,"to":4727000,"pct":20},{"from":4727000,"to":null,"pct":25}]', 1710, 2590),
  (2027, '[{"from":0,"to":923000,"pct":0},{"from":923000,"to":1354000,"pct":10},{"from":1354000,"to":2377000,"pct":15},{"from":2377000,"to":4753000,"pct":20},{"from":4753000,"to":null,"pct":25}]', 1720, 2600)
on conflict (year) do nothing;

-- 3. Rates: only where nobody has typed one ----------------------------------------------------
update public.payroll_rates set value = '9.83'  where key = 'ccss_employee_pct' and value = 'null';
update public.payroll_rates set value = '1'     where key = 'banco_popular_pct' and value = 'null';
update public.payroll_rates set value = '26.83' where key = 'ccss_employer_pct' and value = 'null';
update public.payroll_rates set value = '14'    where key = 'vacation_days_per_50_weeks' and value = 'null';
update public.payroll_rates set value = '"biweekly"' where key = 'period';
delete from public.payroll_rates where key = 'income_tax_brackets' and value = '[]';

create or replace function public.payroll_tax_save(p_year integer, p_brackets jsonb, p_child numeric, p_spouse numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.payroll_require();
  insert into public.payroll_tax_years as t (year, brackets, child_credit, spouse_credit, updated_by_staff)
  values (p_year, p_brackets, coalesce(p_child, 0), coalesce(p_spouse, 0), public.current_staff_id())
  on conflict (year) do update set
    brackets = excluded.brackets, child_credit = excluded.child_credit, spouse_credit = excluded.spouse_credit;
end;
$$;
revoke all on function public.payroll_tax_save(integer, jsonb, numeric, numeric) from public, anon;
grant execute on function public.payroll_tax_save(integer, jsonb, numeric, numeric) to authenticated;

-- 4. Employment data ---------------------------------------------------------------------------
create or replace function public.employment_save(p_staff_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
end;
$$;

-- 5. Days of salary in a period ------------------------------------------------------------------
-- A half month is 15 days and a month 30, whatever the calendar says.
create or replace function public.payroll_salary_days(p_period text, p_start date, p_end date, p_hire date, p_left date)
returns numeric
language sql
immutable
set search_path = public
as $$
  select case
    when p_hire > p_end or p_left < p_start then 0
    else greatest(1,
      case when p_left is null or p_left >= p_end then b.days else least(b.days, p_left - p_start + 1) end
      - greatest(0, coalesce(p_hire - p_start, 0)))
  end::numeric
  from (select case p_period when 'monthly' then 30 when 'biweekly' then 15 else 7 end as days) b;
$$;
revoke all on function public.payroll_salary_days(text, date, date, date, date) from public, anon, authenticated;

-- 6. One line ---------------------------------------------------------------------------------------
create or replace function public.payroll_line_compute(p_line_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  l        public.payroll_lines%rowtype;
  r        public.payroll_runs%rowtype;
  em       public.staff_employment%rowtype;
  o        record;          -- the same person's other half of the month
  v_day    numeric;
  v_qty    numeric;
  v_gross  numeric;
  v_sick   numeric := 0;
  v_ccss   numeric; v_bp numeric; v_emp numeric; v_tax numeric;
  v_credit numeric;
  v_rest   numeric;
  v_mid    date;
begin
  select * into l from public.payroll_lines where id = p_line_id;
  select * into r from public.payroll_runs where id = l.run_id;
  select * into em from public.staff_employment where staff_id = l.staff_id;
  v_qty := coalesce(l.quantity_override, l.quantity);

  if l.pay_type = 'monthly' then
    v_day := l.rate / 30;
    v_gross := round(v_day * greatest(0, v_qty - l.unpaid_days - l.sick_days_employer - l.sick_days_ccss), 2)
             + round(l.rate / 240 * 1.5 * l.overtime_hours, 2)
             + round(v_day * l.holiday_days, 2)
             + l.bonus;
    v_sick := round(v_day * 0.5 * l.sick_days_employer, 2);
  else
    v_gross := round(l.rate * v_qty + l.bonus, 2);
  end if;

  v_ccss := round(v_gross * coalesce((r.rates ->> 'ccss_employee_pct')::numeric, 0) / 100, 2);
  v_bp   := round(v_gross * coalesce((r.rates ->> 'banco_popular_pct')::numeric, 0) / 100, 2);
  v_emp  := round(v_gross * coalesce((r.rates ->> 'ccss_employer_pct')::numeric, 0) / 100, 2);
  v_credit := coalesce(em.children, 0) * coalesce((r.rates ->> 'child_credit')::numeric, 0)
            + case when em.spouse_credit then coalesce((r.rates ->> 'spouse_credit')::numeric, 0) else 0 end;

  if r.period = 'biweekly' then
    v_mid := date_trunc('month', r.period_start)::date + 15;
    -- What the other half is expected to add when it has no line.
    v_rest := case when l.pay_type = 'monthly' then l.rate / 2 else v_gross end;
    if r.period_start < v_mid then
      if em.end_date < v_mid then
        v_tax := greatest(0, public.payroll_income_tax(v_gross, r.rates -> 'income_tax_brackets') - v_credit);
      else
        v_tax := greatest(0, public.payroll_income_tax(v_gross + v_rest, r.rates -> 'income_tax_brackets') - v_credit) / 2;
      end if;
    else
      select pl.gross, pl.income_tax into o
      from public.payroll_lines pl join public.payroll_runs pr on pr.id = pl.run_id
      where pl.staff_id = l.staff_id and pr.period = 'biweekly'
        and pr.period_start = date_trunc('month', r.period_start)::date;
      if found then
        -- Settles the month; below zero it gives back what the first half took too much of.
        v_tax := greatest(0, public.payroll_income_tax(o.gross + v_gross, r.rates -> 'income_tax_brackets') - v_credit) - o.income_tax;
      elsif em.hire_date >= v_mid then
        v_tax := greatest(0, public.payroll_income_tax(v_gross, r.rates -> 'income_tax_brackets') - v_credit);
      else
        -- The first half was paid outside the system: assume a normal one.
        v_tax := greatest(0,
          greatest(0, public.payroll_income_tax(v_gross + v_rest, r.rates -> 'income_tax_brackets') - v_credit)
          - greatest(0, public.payroll_income_tax(v_rest * 2, r.rates -> 'income_tax_brackets') - v_credit) / 2);
      end if;
    end if;
  else
    v_tax := greatest(0, public.payroll_income_tax(v_gross / public.payroll_period_factor(r.period), r.rates -> 'income_tax_brackets') - v_credit)
             * public.payroll_period_factor(r.period);
  end if;
  v_tax := round(v_tax, 2);

  update public.payroll_lines set
    gross = v_gross, sick_pay = v_sick, ccss_employee = v_ccss, banco_popular = v_bp, income_tax = v_tax,
    employer_charges = v_emp,
    net = v_gross + v_sick - v_ccss - v_bp - v_tax - other_deductions,
    updated_at = now(), updated_by_staff = public.current_staff_id()
  where id = p_line_id;

  -- A change in the first half moves the tax of the second one while it is a draft.
  if r.period = 'biweekly' and r.period_start < v_mid then
    perform public.payroll_line_compute(pl.id)
    from public.payroll_lines pl join public.payroll_runs pr on pr.id = pl.run_id
    where pl.staff_id = l.staff_id and pr.period = 'biweekly' and pr.period_start = v_mid and pr.status = 'draft';
  end if;
end;
$$;

create or replace function public.payroll_line_update(p_line_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.payroll_lines%rowtype;
begin
  perform public.payroll_require();
  select * into l from public.payroll_lines where id = p_line_id for update;
  if l.id is null or not public.payroll_can_see(l.staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if (select status from public.payroll_runs where id = l.run_id) <> 'draft' then
    raise exception 'RUN_NOT_DRAFT' using errcode = '22023';
  end if;
  update public.payroll_lines set
    quantity_override  = nullif(p_data ->> 'quantity_override', '')::numeric,
    unpaid_days        = coalesce(nullif(p_data ->> 'unpaid_days', '')::numeric, 0),
    sick_days_employer = coalesce(nullif(p_data ->> 'sick_days_employer', '')::numeric, 0),
    sick_days_ccss     = coalesce(nullif(p_data ->> 'sick_days_ccss', '')::numeric, 0),
    overtime_hours     = coalesce(nullif(p_data ->> 'overtime_hours', '')::numeric, 0),
    holiday_days       = coalesce(nullif(p_data ->> 'holiday_days', '')::numeric, 0),
    bonus = coalesce(nullif(p_data ->> 'bonus', '')::numeric, 0),
    other_deductions = coalesce(nullif(p_data ->> 'other_deductions', '')::numeric, 0),
    note = nullif(btrim(coalesce(p_data ->> 'note', '')), '')
  where id = p_line_id
  returning * into l;
  if l.pay_type = 'monthly'
     and l.unpaid_days + l.sick_days_employer + l.sick_days_ccss > coalesce(l.quantity_override, l.quantity) then
    raise exception 'TOO_MANY_DAYS' using errcode = '22023';
  end if;
  perform public.payroll_line_compute(p_line_id);
  if (select net from public.payroll_lines where id = p_line_id) < 0 then
    raise exception 'NEGATIVE_NET' using errcode = '22023';
  end if;
end;
$$;

-- 7. Runs -----------------------------------------------------------------------------------------------
create or replace function public.payroll_run_create(p_period_start date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period text;
  v_month  date := date_trunc('month', p_period_start)::date;
  v_end    date;
  v_id     uuid;
begin
  perform public.payroll_require();
  select value #>> '{}' into v_period from public.payroll_rates where key = 'period';
  v_period := coalesce(v_period, 'biweekly');
  if p_period_start is null then
    raise exception 'PERIOD_REQUIRED' using errcode = '22023';
  end if;
  if v_period = 'monthly' then
    p_period_start := v_month;
    v_end := (v_month + interval '1 month - 1 day')::date;
  elsif v_period = 'biweekly' then
    if p_period_start < v_month + 15 then
      p_period_start := v_month;
      v_end := v_month + 14;
    else
      p_period_start := v_month + 15;
      v_end := (v_month + interval '1 month - 1 day')::date;
    end if;
  else
    v_end := p_period_start + 6;
  end if;
  -- Never pay the same days twice.
  if exists (select 1 from public.payroll_runs where period_start <= v_end and period_end >= p_period_start) then
    raise exception 'RUN_EXISTS' using errcode = '23505';
  end if;
  insert into public.payroll_runs (period, period_start, period_end)
  values (v_period, p_period_start, v_end)
  returning id into v_id;
  perform public.payroll_run_compute(v_id);
  return v_id;
exception when unique_violation then
  raise exception 'RUN_EXISTS' using errcode = '23505';
end;
$$;

create or replace function public.payroll_run_compute(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r       public.payroll_runs%rowtype;
  v_rates jsonb;
  v_tax   jsonb;
  e       record;
  v_qty   numeric;
  v_from  timestamptz;
  v_to    timestamptz;
  v_line  uuid;
begin
  perform public.payroll_require();
  select * into r from public.payroll_runs where id = p_run_id for update;
  if r.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if r.status <> 'draft' then raise exception 'RUN_NOT_DRAFT' using errcode = '22023'; end if;

  select jsonb_object_agg(key, value) into v_rates from public.payroll_rates;
  -- The tax of the year the period belongs to; none saved → empty, and the screen warns.
  select jsonb_build_object('income_tax_brackets', brackets, 'child_credit', child_credit, 'spouse_credit', spouse_credit)
  into v_tax from public.payroll_tax_years where year = extract(year from r.period_end);
  update public.payroll_runs
  set rates = v_rates || coalesce(v_tax, '{"income_tax_brackets": []}'), computed_at = now()
  where id = p_run_id;

  v_from := (r.period_start::timestamp at time zone 'America/Costa_Rica');
  v_to   := ((r.period_end + 1)::timestamp at time zone 'America/Costa_Rica');

  -- On the run: whoever worked any day of the period and has a salary.
  delete from public.payroll_lines l
  where l.run_id = p_run_id and public.payroll_can_see(l.staff_id)
    and not exists (
      select 1 from public.staff st join public.staff_employment em on em.staff_id = st.id
      where st.id = l.staff_id and em.rate > 0 and (st.active or em.end_date is not null)
        and coalesce(em.hire_date, r.period_start) <= r.period_end
        and coalesce(em.end_date, r.period_end) >= r.period_start);

  for e in
    select st.id, em.pay_type, em.rate, em.hire_date, em.end_date
    from public.staff st
    join public.staff_employment em on em.staff_id = st.id
    where em.rate > 0 and (st.active or em.end_date is not null) and public.payroll_can_see(st.id)
      and coalesce(em.hire_date, r.period_start) <= r.period_end
      and coalesce(em.end_date, r.period_end) >= r.period_start
  loop
    v_qty := case e.pay_type
      when 'monthly' then public.payroll_salary_days(r.period, r.period_start, r.period_end, e.hire_date, e.end_date)
      when 'hourly' then coalesce((
        select round(sum(extract(epoch from (least(t.clock_out, v_to) - greatest(t.clock_in, v_from))) / 3600)::numeric, 2)
        from public.staff_time_entries t
        where t.staff_id = e.id and t.clock_out is not null
          and t.clock_in < v_to and t.clock_out > v_from), 0)
      else (
        select count(*) from public.classes c
        where c.coach_staff_id = e.id and c.status = 'scheduled'
          and c.starts_at >= v_from and c.starts_at < v_to and c.ends_at <= now())
    end;
    insert into public.payroll_lines as pl (run_id, staff_id, pay_type, rate, quantity)
    values (p_run_id, e.id, e.pay_type, e.rate, v_qty)
    on conflict (run_id, staff_id) do update
      set pay_type = excluded.pay_type, rate = excluded.rate, quantity = excluded.quantity,
          -- an override for another pay type means nothing anymore
          quantity_override = case when pl.pay_type = excluded.pay_type then pl.quantity_override end
    returning id into v_line;
    perform public.payroll_line_compute(v_line);
  end loop;
end;
$$;

create or replace function public.payroll_run_set_status(p_run_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.payroll_runs%rowtype;
  v_me  uuid := public.current_staff_id();
begin
  perform public.payroll_require();
  select * into r from public.payroll_runs where id = p_run_id for update;
  if r.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if (r.status, p_status) = ('draft', 'approved') then
    if not exists (select 1 from public.payroll_lines where run_id = p_run_id) then
      raise exception 'RUN_EMPTY' using errcode = '22023';
    end if;
    if exists (select 1 from public.payroll_lines where run_id = p_run_id and net < 0) then
      raise exception 'NEGATIVE_NET' using errcode = '22023';
    end if;
    -- The second half settles the month's tax, so the first one has to be final.
    if r.period = 'biweekly' and exists (
      select 1 from public.payroll_runs
      where period = 'biweekly' and status = 'draft' and period_start < r.period_start
        and period_start = date_trunc('month', r.period_start)::date) then
      raise exception 'FIRST_HALF_DRAFT' using errcode = '22023';
    end if;
    update public.payroll_runs set status = 'approved', approved_at = now(), approved_by_staff = v_me where id = p_run_id;
  elsif (r.status, p_status) = ('approved', 'paid') then
    update public.payroll_runs set status = 'paid', paid_at = now(), paid_by_staff = v_me where id = p_run_id;
  elsif (r.status, p_status) = ('approved', 'draft') then
    if r.period = 'biweekly' and exists (
      select 1 from public.payroll_runs
      where period = 'biweekly' and status <> 'draft' and period_start > r.period_start
        and period_start = date_trunc('month', r.period_start)::date + 15) then
      raise exception 'SECOND_HALF_DONE' using errcode = '22023';
    end if;
    update public.payroll_runs set status = 'draft', approved_at = null, approved_by_staff = null where id = p_run_id;
  else
    raise exception 'BAD_TRANSITION' using errcode = '22023';
  end if;
end;
$$;

-- 8. People: vacations stop adding up on the last day of work -----------------------------------------------
create or replace function public.payroll_people()
returns table (staff_id uuid, full_name text, active boolean, job_title text, hire_date date, pay_type text, rate numeric,
  has_iban boolean, aguinaldo_from date, aguinaldo_to date, aguinaldo numeric, vacation_accrued numeric, vacation_taken numeric)
language plpgsql
stable security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_today date := public.today_cr();
  v_from  date;
  v_days  numeric;
begin
  perform public.payroll_require();
  v_from := make_date(extract(year from v_today)::integer - case when extract(month from v_today) = 12 then 0 else 1 end, 12, 1);
  select (value #>> '{}')::numeric into v_days from public.payroll_rates
  where key = 'vacation_days_per_50_weeks' and value <> 'null';
  return query
  select st.id, st.full_name, st.active, em.job_title, em.hire_date, em.pay_type, em.rate, em.iban is not null,
         v_from, (v_from + interval '1 year - 1 day')::date,
         round(coalesce((
           select sum(pl.gross) from public.payroll_lines pl
           join public.payroll_runs pr on pr.id = pl.run_id
           where pl.staff_id = st.id and pr.status in ('approved', 'paid')
             and pr.period_end between v_from and (v_from + interval '1 year - 1 day')::date), 0) / 12, 2),
         case when v_days is null or em.hire_date is null then null
              else round(v_days * greatest(0, (least(v_today, em.end_date) - em.hire_date)) / 7.0 / 50, 1) end,
         coalesce((select sum(v.days) from public.staff_vacations v where v.staff_id = st.id), 0)
  from public.staff st
  left join public.staff_employment em on em.staff_id = st.id
  where public.payroll_can_see(st.id)
  order by st.active desc, st.full_name;
end;
$$;

$mig$;
execute $mig$
-- 0044: payroll the way ticofit pays (Guillermo, 2026-12-30): everyone on payroll
-- with a fixed monthly salary, paid on the 15th and on the last day of the month.
-- Run in the Supabase SQL editor after supabase/dry-runs/0044_dry_run.sql passes.
--
--   * biweekly = calendar halves: 1–15 and 16–end of month (it was 14 days).
--   * A monthly salary counts in days of a 30-day month: a half is always 15 days,
--     fewer when the person starts or leaves inside it (staff_employment.end_date).
--   * Per line: unpaid days, sick leave (days 1–3: the employer pays half, which is
--     not salary and carries no deductions; from day 4 the CCSS pays), overtime at
--     time and a half (salary / 240) and holidays worked (one more day's pay).
--   * Income tax is monthly: the first half withholds half of the expected month,
--     the second half settles it. Brackets and credits are kept per year.
--   * Rates checked on 2026-12-30 (the accountant still confirms them):
--     CCSS worker 9.83 % (SEM 5.50 + IVM 4.33), Banco Popular 1 %, employer 26.83 %;
--     income tax from Decretos 45333-H (2026) and 46032-H (2027).
--
-- No payroll has been run yet, so no saved line changes meaning. Idempotent.

-- 1. Columns ------------------------------------------------------------------------------
alter table public.staff_employment
  add column if not exists end_date date,
  add column if not exists children smallint not null default 0,
  add column if not exists spouse_credit boolean not null default false;
alter table public.staff_employment drop constraint if exists staff_employment_dates_check;
alter table public.staff_employment add constraint staff_employment_dates_check
  check (end_date is null or hire_date is null or end_date >= hire_date);
alter table public.staff_employment drop constraint if exists staff_employment_children_check;
alter table public.staff_employment add constraint staff_employment_children_check check (children between 0 and 20);

alter table public.payroll_lines
  add column if not exists unpaid_days        numeric(4, 1) not null default 0,
  add column if not exists sick_days_employer numeric(4, 1) not null default 0,
  add column if not exists sick_days_ccss     numeric(4, 1) not null default 0,
  add column if not exists overtime_hours     numeric(6, 2) not null default 0,
  add column if not exists holiday_days       numeric(4, 1) not null default 0,
  add column if not exists sick_pay           numeric(12, 2) not null default 0;
alter table public.payroll_lines drop constraint if exists payroll_lines_days_check;
alter table public.payroll_lines add constraint payroll_lines_days_check check (
  unpaid_days between 0 and 31 and sick_days_employer between 0 and 3 and sick_days_ccss between 0 and 31
  and overtime_hours between 0 and 200 and holiday_days between 0 and 10);

-- 2. Income tax per year --------------------------------------------------------------------
create table if not exists public.payroll_tax_years (
  year             smallint primary key check (year between 2026 and 2100),
  brackets         jsonb not null check (public.payroll_brackets_valid(brackets)),
  child_credit     numeric(10, 2) not null default 0 check (child_credit >= 0),
  spouse_credit    numeric(10, 2) not null default 0 check (spouse_credit >= 0),
  updated_at       timestamptz not null default now(),
  updated_by_staff uuid references public.staff (id) on delete set null
);
comment on table public.payroll_tax_years is 'Monthly salary income tax of each year: brackets and credits.';
alter table public.payroll_tax_years enable row level security;
drop trigger if exists stamp_setting_audit on public.payroll_tax_years;
create trigger stamp_setting_audit before update on public.payroll_tax_years
  for each row execute function public.stamp_setting_audit();
drop policy if exists "payroll reads tax years" on public.payroll_tax_years;
create policy "payroll reads tax years" on public.payroll_tax_years for select to authenticated
  using ((select public.staff_can('payroll.manage')));
revoke all on public.payroll_tax_years from public, anon, authenticated;
grant select on public.payroll_tax_years to authenticated;
grant all on public.payroll_tax_years to service_role;

insert into public.payroll_tax_years (year, brackets, child_credit, spouse_credit) values
  (2026, '[{"from":0,"to":918000,"pct":0},{"from":918000,"to":1347000,"pct":10},{"from":1347000,"to":2364000,"pct":15},{"from":2364000,"to":4727000,"pct":20},{"from":4727000,"to":null,"pct":25}]', 1710, 2590),
  (2027, '[{"from":0,"to":923000,"pct":0},{"from":923000,"to":1354000,"pct":10},{"from":1354000,"to":2377000,"pct":15},{"from":2377000,"to":4753000,"pct":20},{"from":4753000,"to":null,"pct":25}]', 1720, 2600)
on conflict (year) do nothing;

-- 3. Rates: only where nobody has typed one ----------------------------------------------------
update public.payroll_rates set value = '9.83'  where key = 'ccss_employee_pct' and value = 'null';
update public.payroll_rates set value = '1'     where key = 'banco_popular_pct' and value = 'null';
update public.payroll_rates set value = '26.83' where key = 'ccss_employer_pct' and value = 'null';
update public.payroll_rates set value = '14'    where key = 'vacation_days_per_50_weeks' and value = 'null';
update public.payroll_rates set value = '"biweekly"' where key = 'period';
delete from public.payroll_rates where key = 'income_tax_brackets' and value = '[]';

create or replace function public.payroll_tax_save(p_year integer, p_brackets jsonb, p_child numeric, p_spouse numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.payroll_require();
  insert into public.payroll_tax_years as t (year, brackets, child_credit, spouse_credit, updated_by_staff)
  values (p_year, p_brackets, coalesce(p_child, 0), coalesce(p_spouse, 0), public.current_staff_id())
  on conflict (year) do update set
    brackets = excluded.brackets, child_credit = excluded.child_credit, spouse_credit = excluded.spouse_credit;
end;
$$;
revoke all on function public.payroll_tax_save(integer, jsonb, numeric, numeric) from public, anon;
grant execute on function public.payroll_tax_save(integer, jsonb, numeric, numeric) to authenticated;

-- 4. Employment data ---------------------------------------------------------------------------
create or replace function public.employment_save(p_staff_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
end;
$$;

-- 5. Days of salary in a period ------------------------------------------------------------------
-- A half month is 15 days and a month 30, whatever the calendar says.
create or replace function public.payroll_salary_days(p_period text, p_start date, p_end date, p_hire date, p_left date)
returns numeric
language sql
immutable
set search_path = public
as $$
  select case
    when p_hire > p_end or p_left < p_start then 0
    else greatest(1,
      case when p_left is null or p_left >= p_end then b.days else least(b.days, p_left - p_start + 1) end
      - greatest(0, coalesce(p_hire - p_start, 0)))
  end::numeric
  from (select case p_period when 'monthly' then 30 when 'biweekly' then 15 else 7 end as days) b;
$$;
revoke all on function public.payroll_salary_days(text, date, date, date, date) from public, anon, authenticated;

-- 6. One line ---------------------------------------------------------------------------------------
create or replace function public.payroll_line_compute(p_line_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  l        public.payroll_lines%rowtype;
  r        public.payroll_runs%rowtype;
  em       public.staff_employment%rowtype;
  o        record;          -- the same person's other half of the month
  v_day    numeric;
  v_qty    numeric;
  v_gross  numeric;
  v_sick   numeric := 0;
  v_ccss   numeric; v_bp numeric; v_emp numeric; v_tax numeric;
  v_credit numeric;
  v_rest   numeric;
  v_mid    date;
begin
  select * into l from public.payroll_lines where id = p_line_id;
  select * into r from public.payroll_runs where id = l.run_id;
  select * into em from public.staff_employment where staff_id = l.staff_id;
  v_qty := coalesce(l.quantity_override, l.quantity);

  if l.pay_type = 'monthly' then
    v_day := l.rate / 30;
    v_gross := round(v_day * greatest(0, v_qty - l.unpaid_days - l.sick_days_employer - l.sick_days_ccss), 2)
             + round(l.rate / 240 * 1.5 * l.overtime_hours, 2)
             + round(v_day * l.holiday_days, 2)
             + l.bonus;
    v_sick := round(v_day * 0.5 * l.sick_days_employer, 2);
  else
    v_gross := round(l.rate * v_qty + l.bonus, 2);
  end if;

  v_ccss := round(v_gross * coalesce((r.rates ->> 'ccss_employee_pct')::numeric, 0) / 100, 2);
  v_bp   := round(v_gross * coalesce((r.rates ->> 'banco_popular_pct')::numeric, 0) / 100, 2);
  v_emp  := round(v_gross * coalesce((r.rates ->> 'ccss_employer_pct')::numeric, 0) / 100, 2);
  v_credit := coalesce(em.children, 0) * coalesce((r.rates ->> 'child_credit')::numeric, 0)
            + case when em.spouse_credit then coalesce((r.rates ->> 'spouse_credit')::numeric, 0) else 0 end;

  if r.period = 'biweekly' then
    v_mid := date_trunc('month', r.period_start)::date + 15;
    -- What the other half is expected to add when it has no line.
    v_rest := case when l.pay_type = 'monthly' then l.rate / 2 else v_gross end;
    if r.period_start < v_mid then
      if em.end_date < v_mid then
        v_tax := greatest(0, public.payroll_income_tax(v_gross, r.rates -> 'income_tax_brackets') - v_credit);
      else
        v_tax := greatest(0, public.payroll_income_tax(v_gross + v_rest, r.rates -> 'income_tax_brackets') - v_credit) / 2;
      end if;
    else
      select pl.gross, pl.income_tax into o
      from public.payroll_lines pl join public.payroll_runs pr on pr.id = pl.run_id
      where pl.staff_id = l.staff_id and pr.period = 'biweekly'
        and pr.period_start = date_trunc('month', r.period_start)::date;
      if found then
        -- Settles the month; below zero it gives back what the first half took too much of.
        v_tax := greatest(0, public.payroll_income_tax(o.gross + v_gross, r.rates -> 'income_tax_brackets') - v_credit) - o.income_tax;
      elsif em.hire_date >= v_mid then
        v_tax := greatest(0, public.payroll_income_tax(v_gross, r.rates -> 'income_tax_brackets') - v_credit);
      else
        -- The first half was paid outside the system: assume a normal one.
        v_tax := greatest(0,
          greatest(0, public.payroll_income_tax(v_gross + v_rest, r.rates -> 'income_tax_brackets') - v_credit)
          - greatest(0, public.payroll_income_tax(v_rest * 2, r.rates -> 'income_tax_brackets') - v_credit) / 2);
      end if;
    end if;
  else
    v_tax := greatest(0, public.payroll_income_tax(v_gross / public.payroll_period_factor(r.period), r.rates -> 'income_tax_brackets') - v_credit)
             * public.payroll_period_factor(r.period);
  end if;
  v_tax := round(v_tax, 2);

  update public.payroll_lines set
    gross = v_gross, sick_pay = v_sick, ccss_employee = v_ccss, banco_popular = v_bp, income_tax = v_tax,
    employer_charges = v_emp,
    net = v_gross + v_sick - v_ccss - v_bp - v_tax - other_deductions,
    updated_at = now(), updated_by_staff = public.current_staff_id()
  where id = p_line_id;

  -- A change in the first half moves the tax of the second one while it is a draft.
  if r.period = 'biweekly' and r.period_start < v_mid then
    perform public.payroll_line_compute(pl.id)
    from public.payroll_lines pl join public.payroll_runs pr on pr.id = pl.run_id
    where pl.staff_id = l.staff_id and pr.period = 'biweekly' and pr.period_start = v_mid and pr.status = 'draft';
  end if;
end;
$$;

create or replace function public.payroll_line_update(p_line_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.payroll_lines%rowtype;
begin
  perform public.payroll_require();
  select * into l from public.payroll_lines where id = p_line_id for update;
  if l.id is null or not public.payroll_can_see(l.staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if (select status from public.payroll_runs where id = l.run_id) <> 'draft' then
    raise exception 'RUN_NOT_DRAFT' using errcode = '22023';
  end if;
  update public.payroll_lines set
    quantity_override  = nullif(p_data ->> 'quantity_override', '')::numeric,
    unpaid_days        = coalesce(nullif(p_data ->> 'unpaid_days', '')::numeric, 0),
    sick_days_employer = coalesce(nullif(p_data ->> 'sick_days_employer', '')::numeric, 0),
    sick_days_ccss     = coalesce(nullif(p_data ->> 'sick_days_ccss', '')::numeric, 0),
    overtime_hours     = coalesce(nullif(p_data ->> 'overtime_hours', '')::numeric, 0),
    holiday_days       = coalesce(nullif(p_data ->> 'holiday_days', '')::numeric, 0),
    bonus = coalesce(nullif(p_data ->> 'bonus', '')::numeric, 0),
    other_deductions = coalesce(nullif(p_data ->> 'other_deductions', '')::numeric, 0),
    note = nullif(btrim(coalesce(p_data ->> 'note', '')), '')
  where id = p_line_id
  returning * into l;
  if l.pay_type = 'monthly'
     and l.unpaid_days + l.sick_days_employer + l.sick_days_ccss > coalesce(l.quantity_override, l.quantity) then
    raise exception 'TOO_MANY_DAYS' using errcode = '22023';
  end if;
  perform public.payroll_line_compute(p_line_id);
  if (select net from public.payroll_lines where id = p_line_id) < 0 then
    raise exception 'NEGATIVE_NET' using errcode = '22023';
  end if;
end;
$$;

-- 7. Runs -----------------------------------------------------------------------------------------------
create or replace function public.payroll_run_create(p_period_start date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period text;
  v_month  date := date_trunc('month', p_period_start)::date;
  v_end    date;
  v_id     uuid;
begin
  perform public.payroll_require();
  select value #>> '{}' into v_period from public.payroll_rates where key = 'period';
  v_period := coalesce(v_period, 'biweekly');
  if p_period_start is null then
    raise exception 'PERIOD_REQUIRED' using errcode = '22023';
  end if;
  if v_period = 'monthly' then
    p_period_start := v_month;
    v_end := (v_month + interval '1 month - 1 day')::date;
  elsif v_period = 'biweekly' then
    if p_period_start < v_month + 15 then
      p_period_start := v_month;
      v_end := v_month + 14;
    else
      p_period_start := v_month + 15;
      v_end := (v_month + interval '1 month - 1 day')::date;
    end if;
  else
    v_end := p_period_start + 6;
  end if;
  -- Never pay the same days twice.
  if exists (select 1 from public.payroll_runs where period_start <= v_end and period_end >= p_period_start) then
    raise exception 'RUN_EXISTS' using errcode = '23505';
  end if;
  insert into public.payroll_runs (period, period_start, period_end)
  values (v_period, p_period_start, v_end)
  returning id into v_id;
  perform public.payroll_run_compute(v_id);
  return v_id;
exception when unique_violation then
  raise exception 'RUN_EXISTS' using errcode = '23505';
end;
$$;

create or replace function public.payroll_run_compute(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r       public.payroll_runs%rowtype;
  v_rates jsonb;
  v_tax   jsonb;
  e       record;
  v_qty   numeric;
  v_from  timestamptz;
  v_to    timestamptz;
  v_line  uuid;
begin
  perform public.payroll_require();
  select * into r from public.payroll_runs where id = p_run_id for update;
  if r.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if r.status <> 'draft' then raise exception 'RUN_NOT_DRAFT' using errcode = '22023'; end if;

  select jsonb_object_agg(key, value) into v_rates from public.payroll_rates;
  -- The tax of the year the period belongs to; none saved → empty, and the screen warns.
  select jsonb_build_object('income_tax_brackets', brackets, 'child_credit', child_credit, 'spouse_credit', spouse_credit)
  into v_tax from public.payroll_tax_years where year = extract(year from r.period_end);
  update public.payroll_runs
  set rates = v_rates || coalesce(v_tax, '{"income_tax_brackets": []}'), computed_at = now()
  where id = p_run_id;

  v_from := (r.period_start::timestamp at time zone 'America/Costa_Rica');
  v_to   := ((r.period_end + 1)::timestamp at time zone 'America/Costa_Rica');

  -- On the run: whoever worked any day of the period and has a salary.
  delete from public.payroll_lines l
  where l.run_id = p_run_id and public.payroll_can_see(l.staff_id)
    and not exists (
      select 1 from public.staff st join public.staff_employment em on em.staff_id = st.id
      where st.id = l.staff_id and em.rate > 0 and (st.active or em.end_date is not null)
        and coalesce(em.hire_date, r.period_start) <= r.period_end
        and coalesce(em.end_date, r.period_end) >= r.period_start);

  for e in
    select st.id, em.pay_type, em.rate, em.hire_date, em.end_date
    from public.staff st
    join public.staff_employment em on em.staff_id = st.id
    where em.rate > 0 and (st.active or em.end_date is not null) and public.payroll_can_see(st.id)
      and coalesce(em.hire_date, r.period_start) <= r.period_end
      and coalesce(em.end_date, r.period_end) >= r.period_start
  loop
    v_qty := case e.pay_type
      when 'monthly' then public.payroll_salary_days(r.period, r.period_start, r.period_end, e.hire_date, e.end_date)
      when 'hourly' then coalesce((
        select round(sum(extract(epoch from (least(t.clock_out, v_to) - greatest(t.clock_in, v_from))) / 3600)::numeric, 2)
        from public.staff_time_entries t
        where t.staff_id = e.id and t.clock_out is not null
          and t.clock_in < v_to and t.clock_out > v_from), 0)
      else (
        select count(*) from public.classes c
        where c.coach_staff_id = e.id and c.status = 'scheduled'
          and c.starts_at >= v_from and c.starts_at < v_to and c.ends_at <= now())
    end;
    insert into public.payroll_lines as pl (run_id, staff_id, pay_type, rate, quantity)
    values (p_run_id, e.id, e.pay_type, e.rate, v_qty)
    on conflict (run_id, staff_id) do update
      set pay_type = excluded.pay_type, rate = excluded.rate, quantity = excluded.quantity,
          -- an override for another pay type means nothing anymore
          quantity_override = case when pl.pay_type = excluded.pay_type then pl.quantity_override end
    returning id into v_line;
    perform public.payroll_line_compute(v_line);
  end loop;
end;
$$;

create or replace function public.payroll_run_set_status(p_run_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.payroll_runs%rowtype;
  v_me  uuid := public.current_staff_id();
begin
  perform public.payroll_require();
  select * into r from public.payroll_runs where id = p_run_id for update;
  if r.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if (r.status, p_status) = ('draft', 'approved') then
    if not exists (select 1 from public.payroll_lines where run_id = p_run_id) then
      raise exception 'RUN_EMPTY' using errcode = '22023';
    end if;
    if exists (select 1 from public.payroll_lines where run_id = p_run_id and net < 0) then
      raise exception 'NEGATIVE_NET' using errcode = '22023';
    end if;
    -- The second half settles the month's tax, so the first one has to be final.
    if r.period = 'biweekly' and exists (
      select 1 from public.payroll_runs
      where period = 'biweekly' and status = 'draft' and period_start < r.period_start
        and period_start = date_trunc('month', r.period_start)::date) then
      raise exception 'FIRST_HALF_DRAFT' using errcode = '22023';
    end if;
    update public.payroll_runs set status = 'approved', approved_at = now(), approved_by_staff = v_me where id = p_run_id;
  elsif (r.status, p_status) = ('approved', 'paid') then
    update public.payroll_runs set status = 'paid', paid_at = now(), paid_by_staff = v_me where id = p_run_id;
  elsif (r.status, p_status) = ('approved', 'draft') then
    if r.period = 'biweekly' and exists (
      select 1 from public.payroll_runs
      where period = 'biweekly' and status <> 'draft' and period_start > r.period_start
        and period_start = date_trunc('month', r.period_start)::date + 15) then
      raise exception 'SECOND_HALF_DONE' using errcode = '22023';
    end if;
    update public.payroll_runs set status = 'draft', approved_at = null, approved_by_staff = null where id = p_run_id;
  else
    raise exception 'BAD_TRANSITION' using errcode = '22023';
  end if;
end;
$$;

-- 8. People: vacations stop adding up on the last day of work -----------------------------------------------
create or replace function public.payroll_people()
returns table (staff_id uuid, full_name text, active boolean, job_title text, hire_date date, pay_type text, rate numeric,
  has_iban boolean, aguinaldo_from date, aguinaldo_to date, aguinaldo numeric, vacation_accrued numeric, vacation_taken numeric)
language plpgsql
stable security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_today date := public.today_cr();
  v_from  date;
  v_days  numeric;
begin
  perform public.payroll_require();
  v_from := make_date(extract(year from v_today)::integer - case when extract(month from v_today) = 12 then 0 else 1 end, 12, 1);
  select (value #>> '{}')::numeric into v_days from public.payroll_rates
  where key = 'vacation_days_per_50_weeks' and value <> 'null';
  return query
  select st.id, st.full_name, st.active, em.job_title, em.hire_date, em.pay_type, em.rate, em.iban is not null,
         v_from, (v_from + interval '1 year - 1 day')::date,
         round(coalesce((
           select sum(pl.gross) from public.payroll_lines pl
           join public.payroll_runs pr on pr.id = pl.run_id
           where pl.staff_id = st.id and pr.status in ('approved', 'paid')
             and pr.period_end between v_from and (v_from + interval '1 year - 1 day')::date), 0) / 12, 2),
         case when v_days is null or em.hire_date is null then null
              else round(v_days * greatest(0, (least(v_today, em.end_date) - em.hire_date)) / 7.0 / 50, 1) end,
         coalesce((select sum(v.days) from public.staff_vacations v where v.staff_id = st.id), 0)
  from public.staff st
  left join public.staff_employment em on em.staff_id = st.id
  where public.payroll_can_see(st.id)
  order by st.active desc, st.full_name;
end;
$$;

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
declare
  a uuid; b uuid; f text[] := '{}'; desk_id uuid; r1 uuid; r2 uuid; r3 uuid; la uuid; lb uuid; v text; l public.payroll_lines%rowtype; base integer;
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
  f := f || public.dryrun_check('coach tax', $q$select public.payroll_tax_save(2028, '[]', 0, 0)$q$, '%NOT_ALLOWED%');
  f := f || public.dryrun_check('coach reads tax', 'select * from public.payroll_tax_years', 'ok:0');
  f := f || public.dryrun_check('coach run', $q$select public.payroll_run_create('2031-01-10')$q$, '%NOT_ALLOWED%');
  -- The owner
  perform set_config('request.headers', '{"x-staff-token":"dry-a"}', true);
  f := f || public.dryrun_check('reads tax', 'select * from public.payroll_tax_years where year in (2026, 2027)', 'ok:2');
  f := f || public.dryrun_check('helper closed', $q$select public.payroll_salary_days('biweekly','2031-01-01','2031-01-15',null,null)$q$, '%permission denied%');
  perform public.payroll_tax_save(2031, (select brackets from public.payroll_tax_years where year = 2027), 1720, 2600);
  -- a earns 600.000 (no tax); b 2.000.000 with a child and spouse
  perform public.employment_save(a, '{"rate":"600000","hire_date":"2030-01-01"}');
  perform public.employment_save(b, '{"rate":"2000000","hire_date":"2030-01-01","children":"1","spouse_credit":true}');
  f := f || public.dryrun_check('end before hire', format($q$select public.employment_save(%L, '{"rate":"1","hire_date":"2030-01-02","end_date":"2030-01-01"}')$q$, a), '%dates_check%');
  r1 := public.payroll_run_create('2031-01-09');
  r2 := public.payroll_run_create('2031-01-31');
  f := f || public.dryrun_check('halves', format($q$select 1 from public.payroll_runs where (id = %L and period_start = '2031-01-01' and period_end = '2031-01-15') or (id = %L and period_start = '2031-01-16' and period_end = '2031-01-31')$q$, r1, r2), 'ok:2');
  f := f || public.dryrun_check('twice', $q$select public.payroll_run_create('2031-01-20')$q$, '%RUN_EXISTS%');
  select * into l from public.payroll_lines where run_id = r1 and staff_id = a; la := l.id;
  -- 300.000: CCSS 29.490, BP 3.000, employer 80.490, net 267.510
  if (l.quantity, l.gross, l.ccss_employee, l.banco_popular, l.income_tax, l.net, l.employer_charges) is distinct from (15, 300000, 29490, 3000, 0, 267510, 80490) then f := f || ('plain ' || l::text); end if;
  select * into l from public.payroll_lines where run_id = r1 and staff_id = b; lb := l.id;
  -- Month tax: 43.100 + 646.000 × 15 % = 140.000 − 4.320 = 135.680 → 67.840 per half
  if l.income_tax <> 67840 then f := f || ('tax first ' || l.income_tax); end if;
  if (select income_tax from public.payroll_lines where run_id = r2 and staff_id = b) <> 67840 then f := f || 'tax second'::text; end if;
  -- 1 unpaid, 3 sick, 1 CCSS, 4 h extra, 1 holiday: 10 × 20.000 + 15.000 + 20.000 = 235.000; sick 30.000
  perform public.payroll_line_update(la, '{"unpaid_days":"1","sick_days_employer":"3","sick_days_ccss":"1","overtime_hours":"4","holiday_days":"1"}');
  select * into l from public.payroll_lines where id = la;
  if (l.gross, l.sick_pay, l.net) is distinct from (235000, 30000, round(235000 * 0.8917 + 30000, 2)) then f := f || ('adjust ' || l::text); end if;
  f := f || public.dryrun_check('too many days', format($q$select public.payroll_line_update(%L, '{"unpaid_days":"16"}')$q$, la), '%TOO_MANY_DAYS%');
  f := f || public.dryrun_check('sick over 3', format($q$select public.payroll_line_update(%L, '{"sick_days_employer":"4"}')$q$, la), '%days_check%');
  f := f || public.dryrun_check('negative net', format($q$select public.payroll_line_update(%L, '{"other_deductions":"900000"}')$q$, la), '%NEGATIVE_NET%');
  -- A bonus in the first half: the month still settles exactly (month 2.500.000)
  perform public.payroll_line_update(lb, '{"bonus":"500000"}');
  if (select sum(income_tax) from public.payroll_lines where staff_id = b and run_id in (r1, r2)) <> 43100 + 153450 + 24600 - 4320 then f := f || 'month tax'::text; end if;
  -- The whole second half unpaid: the second half: tax comes back
  perform public.payroll_line_update((select id from public.payroll_lines where run_id = r2 and staff_id = b), '{"unpaid_days":"15"}');
  if (select sum(income_tax) from public.payroll_lines where staff_id = b and run_id in (r1, r2)) <> 43100 + 146000 * 0.15 - 4320 then f := f || 'tax back'::text; end if;
  f := f || public.dryrun_check('refund only', format('select 1 from public.payroll_lines where run_id = %L and staff_id = %L and gross = 0 and net > 0', r2, b), 'ok:1');
  perform public.payroll_line_update((select id from public.payroll_lines where run_id = r2 and staff_id = b), '{}');
  -- Order of approval
  f := f || public.dryrun_check('second first', format($q$select public.payroll_run_set_status(%L, 'approved')$q$, r2), '%FIRST_HALF_DRAFT%');
  perform public.payroll_run_set_status(r1, 'approved');
  f := f || public.dryrun_check('frozen', format($q$select public.payroll_line_update(%L, '{}')$q$, la), '%RUN_NOT_DRAFT%');
  perform public.payroll_run_set_status(r2, 'approved');
  f := f || public.dryrun_check('back to draft', format($q$select public.payroll_run_set_status(%L, 'draft')$q$, r1), '%SECOND_HALF_DONE%');
  perform public.payroll_run_set_status(r1, 'paid');
  f := f || public.dryrun_check('paid is final', format($q$select public.payroll_run_set_status(%L, 'draft')$q$, r1), '%BAD_TRANSITION%');
  -- Starts on the 10th, leaves on the 20th of February (28 days)
  perform public.employment_save(a, '{"rate":"600000","hire_date":"2031-02-10","end_date":"2031-02-20"}');
  r1 := public.payroll_run_create('2031-02-01'); r2 := public.payroll_run_create('2031-02-28'); r3 := public.payroll_run_create('2031-03-01');
  v := (select string_agg(pl.quantity::int::text, ',' order by pr.period_start) from public.payroll_lines pl join public.payroll_runs pr on pr.id = pl.run_id where pl.staff_id = a and pr.id in (r1, r2, r3));
  if v is distinct from '6,5' then f := f || ('partial ' || coalesce(v, 'null')); end if;
  v := (select quantity::int::text from public.payroll_lines where run_id = r2 and staff_id = b);
  if v <> '15' then f := f || ('february ' || v); end if;
  -- A year with no brackets
  r1 := public.payroll_run_create('2032-01-01');
  f := f || public.dryrun_check('year without tax', format($q$select 1 from public.payroll_runs where id = %L and rates -> 'income_tax_brackets' = '[]'$q$, r1), 'ok:1');
  f := f || public.dryrun_check('people', $q$select * from public.payroll_people() where full_name like 'DEMO%'$q$, 'ok:2');
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon', 'select * from public.payroll_tax_years', '%permission denied%');
  f := f || public.dryrun_check('anon save', $q$select public.payroll_tax_save(2028, '[]', 0, 0)$q$, '%permission denied%');
  execute 'reset role';
  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0044 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
