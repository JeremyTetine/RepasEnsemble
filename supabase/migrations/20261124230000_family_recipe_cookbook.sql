alter table public.family_recipes
  add column if not exists description text,
  add column if not exists photo_url text,
  add column if not exists category text not null default 'other',
  add column if not exists prep_minutes integer,
  add column if not exists cook_minutes integer,
  add column if not exists steps text,
  add column if not exists source text;

alter table public.family_recipes
  add constraint family_recipes_category_check
    check (category in ('starter', 'main', 'dessert', 'breakfast', 'side', 'other')),
  add constraint family_recipes_photo_url_check
    check (photo_url is null or photo_url ~* '^https://[^[:space:]]+$'),
  add constraint family_recipes_prep_minutes_check
    check (prep_minutes is null or prep_minutes >= 0),
  add constraint family_recipes_cook_minutes_check
    check (cook_minutes is null or cook_minutes >= 0);

drop function if exists public.save_family_recipe(
  uuid, uuid, text, integer, text, boolean, jsonb
);

create function public.save_family_recipe(
  p_family_id uuid,
  p_recipe_id uuid,
  p_name text,
  p_base_servings integer,
  p_description text,
  p_photo_url text,
  p_category text,
  p_prep_minutes integer,
  p_cook_minutes integer,
  p_steps text,
  p_source text,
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
  is_admin boolean;
  can_edit_proposal boolean;
begin
  if auth.uid() is null or not public.is_family_member(p_family_id) then
    raise exception 'not authorized';
  end if;

  is_admin := public.is_family_admin(p_family_id);
  if not is_admin and coalesce(p_verified, false) then
    raise exception 'only family administrators can verify recipes';
  end if;

  if p_recipe_id is not null and not is_admin then
    select exists (
      select 1
      from public.family_recipes
      where id = p_recipe_id
        and family_id = p_family_id
        and created_by = auth.uid()
        and not verified
    )
    into can_edit_proposal;

    if not coalesce(can_edit_proposal, false) then
      raise exception 'only your own unverified proposal can be edited';
    end if;
  end if;

  if btrim(coalesce(p_name, '')) = '' or p_base_servings is null or p_base_servings <= 0 then
    raise exception 'recipe name and positive serving count are required';
  end if;

  if p_category is null
    or p_category not in ('starter', 'main', 'dessert', 'breakfast', 'side', 'other') then
    raise exception 'invalid recipe category';
  end if;

  if p_prep_minutes < 0 or p_cook_minutes < 0 then
    raise exception 'recipe times cannot be negative';
  end if;

  if nullif(btrim(coalesce(p_photo_url, '')), '') is not null
    and btrim(p_photo_url) !~* '^https://[^[:space:]]+$' then
    raise exception 'photo URL must use HTTPS';
  end if;

  if jsonb_typeof(coalesce(p_ingredients, '[]'::jsonb)) <> 'array' then
    raise exception 'ingredients must be an array';
  end if;

  if is_admin and coalesce(p_verified, false)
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
      family_id,
      name,
      description,
      photo_url,
      category,
      base_servings,
      prep_minutes,
      cook_minutes,
      steps,
      source,
      notes,
      verified,
      created_by
    )
    values (
      p_family_id,
      btrim(p_name),
      nullif(btrim(coalesce(p_description, '')), ''),
      nullif(btrim(coalesce(p_photo_url, '')), ''),
      p_category,
      p_base_servings,
      p_prep_minutes,
      p_cook_minutes,
      nullif(btrim(coalesce(p_steps, '')), ''),
      nullif(btrim(coalesce(p_source, '')), ''),
      nullif(btrim(coalesce(p_notes, '')), ''),
      is_admin and coalesce(p_verified, false),
      auth.uid()
    )
    returning id into saved_recipe_id;
  else
    update public.family_recipes
    set name = btrim(p_name),
        description = nullif(btrim(coalesce(p_description, '')), ''),
        photo_url = nullif(btrim(coalesce(p_photo_url, '')), ''),
        category = p_category,
        base_servings = p_base_servings,
        prep_minutes = p_prep_minutes,
        cook_minutes = p_cook_minutes,
        steps = nullif(btrim(coalesce(p_steps, '')), ''),
        source = nullif(btrim(coalesce(p_source, '')), ''),
        notes = nullif(btrim(coalesce(p_notes, '')), ''),
        verified = is_admin and coalesce(p_verified, false),
        updated_at = timezone('utc', now())
    where id = p_recipe_id
      and family_id = p_family_id
      and (
        is_admin
        or (created_by = auth.uid() and not verified)
      )
    returning id into saved_recipe_id;

    if saved_recipe_id is null then
      raise exception 'recipe not found or not editable';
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
  uuid, uuid, text, integer, text, text, text, integer, integer,
  text, text, text, boolean, jsonb
) from public, anon, authenticated;
grant execute on function public.save_family_recipe(
  uuid, uuid, text, integer, text, text, text, integer, integer,
  text, text, text, boolean, jsonb
) to authenticated;

grant delete on public.family_recipes to authenticated;

revoke all on public.weekly_meal_recipes from public, anon, authenticated;
grant select, insert, update, delete on public.weekly_meal_recipes
  to authenticated;
