-- Restaure la clôture du questionnaire le jeudi 14 h (Europe/Paris).
-- Remplace la règle vendredi 21 h introduite par la migration
-- 20261129120000_friday_close_sunday_summary.sql. Le récapitulatif
-- hebdomadaire reste envoyé le dimanche soir (cron + Edge Function inchangés).

create or replace function public.block_closed_meal_response()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  closure timestamptz;
  response_week date;
begin
  if tg_op = 'DELETE' then
    response_week := old.week_start;
  else
    response_week := new.week_start;
  end if;

  if extract(isodow from response_week) <> 1 then
    raise exception 'week_start must be a Monday';
  end if;

  if response_week <> date_trunc(
    'week',
    timezone('Europe/Paris', now())
  )::date then
    raise exception 'responses are only available for the current week';
  end if;

  closure := ((response_week::timestamp + interval '3 days 14 hours')
              at time zone 'Europe/Paris');

  if now() >= closure then
    raise exception 'responses closed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

drop trigger if exists meal_responses_close_trigger on public.meal_responses;
create trigger meal_responses_close_trigger
before insert or update or delete
on public.meal_responses
for each row execute function public.block_closed_meal_response();

create or replace function public.block_closed_weekly_menu()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  closure timestamptz;
  menu_week date;
begin
  if tg_op = 'DELETE' then
    menu_week := old.week_start;
  else
    menu_week := new.week_start;
  end if;

  if extract(isodow from menu_week) <> 1 then
    raise exception 'week_start must be a Monday';
  end if;

  if menu_week <> date_trunc(
    'week',
    timezone('Europe/Paris', now())
  )::date then
    raise exception 'menus are only available for the current week';
  end if;

  closure := ((menu_week::timestamp + interval '3 days 14 hours')
              at time zone 'Europe/Paris');

  if now() >= closure then
    raise exception 'menu period closed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

drop trigger if exists weekly_menus_close_trigger on public.weekly_menus;
create trigger weekly_menus_close_trigger
before insert or update or delete
on public.weekly_menus
for each row execute function public.block_closed_weekly_menu();
