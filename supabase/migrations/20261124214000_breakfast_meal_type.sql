alter table public.weekly_meal_recipes
  drop constraint if exists weekly_meal_recipes_meal_id_check;

alter table public.weekly_meal_recipes
  add constraint weekly_meal_recipes_meal_id_check
  check (meal_id in ('breakfast', 'lunch', 'dinner'));

drop trigger if exists weekly_meal_recipes_close_trigger
  on public.weekly_meal_recipes;

create trigger weekly_meal_recipes_close_trigger
before insert or update or delete
on public.weekly_meal_recipes
for each row execute function public.block_closed_weekly_menu();
