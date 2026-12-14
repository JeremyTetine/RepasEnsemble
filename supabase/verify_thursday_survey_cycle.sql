-- Read-only verification. Run only after applying the Thursday survey migration.
do $$
declare
  helper_definition text;
  response_trigger_definition text;
  menu_trigger_definition text;
begin
  if public.current_survey_week_start(timestamptz '2026-12-17 12:59:59+00') <> date '2026-12-10'
    or public.current_survey_week_start(timestamptz '2026-12-17 13:00:00+00') <> date '2026-12-17' then
    raise exception 'Winter Thursday 14:00 boundary verification failed';
  end if;

  if public.current_survey_week_start(timestamptz '2026-04-02 11:59:59+00') <> date '2026-03-26'
    or public.current_survey_week_start(timestamptz '2026-04-02 12:00:00+00') <> date '2026-04-02' then
    raise exception 'Spring DST Thursday 14:00 boundary verification failed';
  end if;

  if public.current_survey_week_start(timestamptz '2026-10-29 12:59:59+00') <> date '2026-10-22'
    or public.current_survey_week_start(timestamptz '2026-10-29 13:00:00+00') <> date '2026-10-29' then
    raise exception 'Autumn DST Thursday 14:00 boundary verification failed';
  end if;

  if not has_table_privilege('service_role', 'public.weekly_reminder_deliveries', 'INSERT')
    or not has_table_privilege('service_role', 'public.weekly_reminder_deliveries', 'UPDATE')
    or has_table_privilege('authenticated', 'public.weekly_reminder_deliveries', 'SELECT')
    or has_table_privilege('anon', 'public.weekly_reminder_deliveries', 'SELECT') then
    raise exception 'Reminder delivery table privileges are not restricted as expected';
  end if;

  if not (
    select relrowsecurity
    from pg_class
    where oid = 'public.weekly_reminder_deliveries'::regclass
  ) then
    raise exception 'Reminder delivery table must have RLS enabled';
  end if;

  if exists (
    select 1
    from pg_policy
    where polrelid = 'public.weekly_reminder_deliveries'::regclass
  ) then
    raise exception 'Reminder delivery table must not expose any RLS policies';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.weekly_meal_recipes'::regclass
      and conname = 'weekly_meal_recipes_survey_cycle_day_index_check'
      and pg_get_constraintdef(oid) ilike '%day_index%'
      and pg_get_constraintdef(oid) ilike '%7%'
  ) then
    raise exception 'Recipe assignment day index does not support day 7';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.meal_responses'::regclass
      and conname = 'meal_responses_survey_cycle_day_index_check'
      and pg_get_constraintdef(oid) ilike '%day_index%'
      and pg_get_constraintdef(oid) ilike '%7%'
  ) or not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.weekly_menus'::regclass
      and conname = 'weekly_menus_survey_cycle_day_index_check'
      and pg_get_constraintdef(oid) ilike '%day_index%'
      and pg_get_constraintdef(oid) ilike '%7%'
  ) then
    raise exception 'Response or menu day index does not support day 7';
  end if;

  select pg_get_functiondef('public.current_survey_week_start(timestamptz)'::regprocedure)
  into helper_definition;
  if helper_definition not ilike '%Europe/Paris%'
    or helper_definition not ilike '%14:00%'
    or not has_function_privilege(
      'authenticated',
      'public.current_survey_week_start(timestamptz)',
      'EXECUTE'
    )
    or not has_function_privilege(
      'service_role',
      'public.current_survey_week_start(timestamptz)',
      'EXECUTE'
    )
    or (
      select prosecdef
      from pg_proc
      where oid = 'public.current_survey_week_start(timestamptz)'::regprocedure
    )
    or not exists (
      select 1
      from pg_proc
      where oid = 'public.current_survey_week_start(timestamptz)'::regprocedure
        and array_to_string(proconfig, ',') like '%search_path=pg_catalog, public, pg_temp%'
    )
    or has_function_privilege(
      'anon',
      'public.current_survey_week_start(timestamptz)',
      'EXECUTE'
    ) then
    raise exception 'Survey period helper definition or EXECUTE privileges are invalid';
  end if;

  select pg_get_functiondef('public.block_closed_meal_response()'::regprocedure)
  into response_trigger_definition;
  if response_trigger_definition not ilike '%current_survey_week_start%'
    or response_trigger_definition not ilike '%breakfast%'
    or response_trigger_definition not ilike '%responses closed%'
    or (
      select prosecdef
      from pg_proc
      where oid = 'public.block_closed_meal_response()'::regprocedure
    )
    or not exists (
      select 1
      from pg_proc
      where oid = 'public.block_closed_meal_response()'::regprocedure
        and array_to_string(proconfig, ',') like '%search_path=pg_catalog, public, pg_temp%'
    ) then
    raise exception 'Response trigger does not enforce the active period, close, and meal rules';
  end if;

  select pg_get_functiondef('public.block_closed_weekly_menu()'::regprocedure)
  into menu_trigger_definition;
  if menu_trigger_definition not ilike '%current_survey_week_start%'
    or menu_trigger_definition not ilike '%menu period closed%'
    or (
      select prosecdef
      from pg_proc
      where oid = 'public.block_closed_weekly_menu()'::regprocedure
    )
    or not exists (
      select 1
      from pg_proc
      where oid = 'public.block_closed_weekly_menu()'::regprocedure
        and array_to_string(proconfig, ',') like '%search_path=pg_catalog, public, pg_temp%'
    ) then
    raise exception 'Menu and recipe trigger does not enforce period closure';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.meal_responses'::regclass
      and tgname = 'meal_responses_close_trigger'
      and not tgisinternal
      and tgenabled <> 'D'
  ) or not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.weekly_menus'::regclass
      and tgname = 'weekly_menus_close_trigger'
      and not tgisinternal
      and tgenabled <> 'D'
  ) or not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.weekly_meal_recipes'::regclass
      and tgname = 'weekly_meal_recipes_close_trigger'
      and not tgisinternal
      and tgenabled <> 'D'
  ) then
    raise exception 'One or more survey closure triggers are missing or disabled';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.weekly_reminder_deliveries'::regclass
      and contype = 'p'
      and pg_get_constraintdef(oid) ilike '%family_id, week_start, member_id%'
  ) then
    raise exception 'Reminder delivery idempotency primary key is missing';
  end if;
end;
$$;

select
  'Thursday cycle, Paris cutoff, protected writes, and reminder idempotency verified'
  as verification_result;
