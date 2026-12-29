-- Suppression de compte : les données PARTAGÉES de la famille ne
-- doivent pas disparaître avec leur auteur.
--
-- Contexte : meal_guests, shopping_expenses, week_templates et polls
-- référencent auth.users via created_by avec ON DELETE CASCADE :
-- supprimer un compte emporterait les invités enregistrés, les
-- dépenses de courses et les semaines types de toute la famille.
-- On passe ces clés étrangères en ON DELETE SET NULL (colonne
-- rendue nullable) : la donnée reste, sans auteur.
--
-- La migration est defensive : chaque table est vérifiée avant
-- d'agir, les contraintes sont retrouvées par leur colonne
-- (created_by → auth.users) quelle que soit leur convention de nom.
-- Aucune donnée n'est modifiée : seules les contraintes et la
-- nullabilité changent. Idempotente.

do $$
declare
  t text;
  con record;
begin
  foreach t in array array[
    'meal_guests',
    'shopping_expenses',
    'week_templates',
    'polls'
  ] loop
    -- Table absente : on passe (aucune action).
    if to_regclass('public.' || t) is null then
      continue;
    end if;

    -- Colonne created_by absente : rien à faire.
    if not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = t
        and column_name = 'created_by'
    ) then
      continue;
    end if;

    -- created_by devient nullable : l'auteur peut disparaître.
    execute format(
      'alter table public.%I alter column created_by drop not null',
      t
    );

    -- Supprime les FK existantes created_by → auth.users (toute
    -- action de suppression), puis les recrée en SET NULL.
    for con in
      select c.conname
      from pg_constraint c
      join pg_attribute a
        on a.attrelid = c.conrelid
       and a.attnum = any (c.conkey)
      where c.conrelid = ('public.' || t)::regclass
        and c.contype = 'f'
        and c.confrelid = 'auth.users'::regclass
        and a.attname = 'created_by'
    loop
      execute format(
        'alter table public.%I drop constraint %I',
        t,
        con.conname
      );
    end loop;

    execute format(
      'alter table public.%I add constraint %I '
      || 'foreign key (created_by) references auth.users(id) '
      || 'on delete set null',
      t,
      t || '_created_by_fkey'
    );
  end loop;
end $$;
