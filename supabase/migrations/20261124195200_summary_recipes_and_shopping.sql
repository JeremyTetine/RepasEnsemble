alter table public.weekly_jobs
  add column if not exists attempt_count integer not null default 0,
  add column if not exists next_attempt_at timestamptz,
  add column if not exists locked_at timestamptz,
  add column if not exists push_attempted_at timestamptz,
  add column if not exists push_sent_at timestamptz,
  add column if not exists push_error text;

create index if not exists weekly_jobs_retry_idx
  on public.weekly_jobs(next_attempt_at)
  where summary_sent_at is null;

create or replace function public.claim_weekly_summary_job(
  p_family_id uuid,
  p_week_start date
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed_id uuid;
begin
  insert into public.weekly_jobs(family_id, week_start, status)
  values (p_family_id, p_week_start, 'pending')
  on conflict (family_id, week_start) do nothing;

  update public.weekly_jobs as job
  set locked_at = timezone('utc', now()),
      attempt_count = job.attempt_count + 1,
      updated_at = timezone('utc', now())
  where job.family_id = p_family_id
    and job.week_start = p_week_start
    and job.status <> 'sent'
    and job.attempt_count < 6
    and (job.locked_at is null or job.locked_at < now() - interval '10 minutes')
    and (job.next_attempt_at is null or job.next_attempt_at <= now())
  returning job.id into claimed_id;

  return claimed_id;
end;
$$;

revoke all on function public.claim_weekly_summary_job(uuid, date)
  from public, anon, authenticated;
grant execute on function public.claim_weekly_summary_job(uuid, date)
  to service_role;

create table if not exists public.family_recipes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  base_servings integer not null check (base_servings > 0),
  notes text,
  verified boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (family_id, id)
);

create unique index if not exists family_recipes_name_idx
  on public.family_recipes(family_id, lower(btrim(name)));

create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  recipe_id uuid not null,
  name text not null check (btrim(name) <> ''),
  quantity numeric not null check (quantity > 0),
  unit text not null check (btrim(unit) <> ''),
  position integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  foreign key (family_id, recipe_id)
    references public.family_recipes(family_id, id)
    on delete cascade
);

create index if not exists recipe_ingredients_family_recipe_idx
  on public.recipe_ingredients(family_id, recipe_id, position);

create table if not exists public.weekly_meal_recipes (
  family_id uuid not null references public.families(id) on delete cascade,
  week_start date not null,
  day_index smallint not null check (day_index between 0 and 6),
  meal_id text not null check (meal_id in ('lunch', 'dinner')),
  recipe_id uuid not null,
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (family_id, week_start, day_index, meal_id),
  foreign key (family_id, recipe_id)
    references public.family_recipes(family_id, id)
    on delete restrict
);

alter table public.family_recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.weekly_meal_recipes enable row level security;

drop policy if exists "family members read recipes"
  on public.family_recipes;
create policy "family members read recipes"
on public.family_recipes
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists "family admins create recipes"
  on public.family_recipes;
create policy "family admins create recipes"
on public.family_recipes
for insert
to authenticated
with check (public.is_family_admin(family_id));

drop policy if exists "family admins update recipes"
  on public.family_recipes;
create policy "family admins update recipes"
on public.family_recipes
for update
to authenticated
using (public.is_family_admin(family_id))
with check (public.is_family_admin(family_id));

drop policy if exists "family admins delete recipes"
  on public.family_recipes;
create policy "family admins delete recipes"
on public.family_recipes
for delete
to authenticated
using (public.is_family_admin(family_id));

drop policy if exists "family members read recipe ingredients"
  on public.recipe_ingredients;
create policy "family members read recipe ingredients"
on public.recipe_ingredients
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists "family admins manage recipe ingredients"
  on public.recipe_ingredients;
create policy "family admins manage recipe ingredients"
on public.recipe_ingredients
for all
to authenticated
using (public.is_family_admin(family_id))
with check (public.is_family_admin(family_id));

drop policy if exists "family members read weekly meal recipes"
  on public.weekly_meal_recipes;
create policy "family members read weekly meal recipes"
on public.weekly_meal_recipes
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists "family admins manage weekly meal recipes"
  on public.weekly_meal_recipes;
create policy "family admins manage weekly meal recipes"
on public.weekly_meal_recipes
for all
to authenticated
using (public.is_family_admin(family_id))
with check (public.is_family_admin(family_id));

create or replace function public.save_family_recipe(
  p_family_id uuid,
  p_recipe_id uuid,
  p_name text,
  p_base_servings integer,
  p_notes text,
  p_verified boolean,
  p_ingredients jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  saved_recipe_id uuid;
begin
  if auth.uid() is null or not public.is_family_admin(p_family_id) then
    raise exception 'not authorized';
  end if;

  if btrim(coalesce(p_name, '')) = '' or p_base_servings <= 0 then
    raise exception 'recipe name and positive serving count are required';
  end if;

  if jsonb_typeof(coalesce(p_ingredients, '[]'::jsonb)) <> 'array' then
    raise exception 'ingredients must be an array';
  end if;

  if coalesce(p_verified, false)
    and jsonb_array_length(coalesce(p_ingredients, '[]'::jsonb)) = 0 then
    raise exception 'a verified recipe must have at least one ingredient';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_ingredients, '[]'::jsonb))
      as ingredient(name text, quantity numeric, unit text)
    where btrim(coalesce(ingredient.name, '')) = ''
      or ingredient.quantity is null
      or ingredient.quantity <= 0
      or btrim(coalesce(ingredient.unit, '')) = ''
  ) then
    raise exception 'each ingredient requires a name, positive quantity, and unit';
  end if;

  if p_recipe_id is null then
    insert into public.family_recipes(
      family_id, name, base_servings, notes, verified, created_by
    )
    values (
      p_family_id,
      btrim(p_name),
      p_base_servings,
      nullif(btrim(coalesce(p_notes, '')), ''),
      coalesce(p_verified, false),
      auth.uid()
    )
    returning id into saved_recipe_id;
  else
    update public.family_recipes
    set name = btrim(p_name),
        base_servings = p_base_servings,
        notes = nullif(btrim(coalesce(p_notes, '')), ''),
        verified = coalesce(p_verified, false),
        updated_at = timezone('utc', now())
    where id = p_recipe_id
      and family_id = p_family_id
    returning id into saved_recipe_id;

    if saved_recipe_id is null then
      raise exception 'recipe not found in this family';
    end if;
  end if;

  delete from public.recipe_ingredients
  where family_id = p_family_id
    and recipe_id = saved_recipe_id;

  insert into public.recipe_ingredients(
    family_id, recipe_id, name, quantity, unit, position
  )
  select
    p_family_id,
    saved_recipe_id,
    btrim(ingredient.value ->> 'name'),
    (ingredient.value ->> 'quantity')::numeric,
    btrim(ingredient.value ->> 'unit'),
    (ingredient.ordinality - 1)::integer
  from jsonb_array_elements(coalesce(p_ingredients, '[]'::jsonb))
    with ordinality as ingredient(value, ordinality);

  return saved_recipe_id;
end;
$$;

revoke all on function public.save_family_recipe(
  uuid, uuid, text, integer, text, boolean, jsonb
) from public, anon, authenticated;
grant execute on function public.save_family_recipe(
  uuid, uuid, text, integer, text, boolean, jsonb
) to authenticated;

revoke all on table public.family_recipes, public.recipe_ingredients
  from public, anon, authenticated;
grant select on public.family_recipes, public.recipe_ingredients
  to authenticated;
