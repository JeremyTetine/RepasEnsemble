-- Repas Ensemble : sondage d'événement public sans compte.
-- Un organisateur crée un événement (titre + créneaux datés ou repas)
-- et partage un lien /poll/<token>. Les participants répondent présent /
-- absent + invités depuis leur appareil, sans compte ni e-mail.
--
-- Accès : les tables sont fermées (RLS activée, aucune policy directe).
-- Seules les fonctions SECURITY DEFINER ci-dessous lisent/écrivent,
-- et chacune vérifie le token de l'événement. Un participant ne peut
-- modifier que SES réponses (respondent_id = identifiant généré sur
-- son appareil, conservé en localStorage).

create table if not exists public.event_polls (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  title text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.event_poll_slots (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.event_polls (id) on delete cascade,
  position integer not null,
  label text not null,
  event_date date,
  created_at timestamptz not null default now()
);

create index if not exists event_poll_slots_poll_idx
  on public.event_poll_slots (poll_id, position);

create table if not exists public.event_poll_responses (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.event_polls (id) on delete cascade,
  slot_id uuid not null
    references public.event_poll_slots (id) on delete cascade,
  respondent_id uuid not null,
  name text not null,
  status text not null check (status in ('present', 'absent')),
  guests integer not null default 0 check (guests >= 0 and guests <= 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (slot_id, respondent_id)
);

create index if not exists event_poll_responses_poll_idx
  on public.event_poll_responses (poll_id);

alter table public.event_polls enable row level security;
alter table public.event_poll_slots enable row level security;
alter table public.event_poll_responses enable row level security;

-- Aucun accès direct : anon et authenticated ne voient rien sans
-- passer par les fonctions ci-dessous. service_role conserve tout.
revoke all on public.event_polls from anon, authenticated;
revoke all on public.event_poll_slots from anon, authenticated;
revoke all on public.event_poll_responses from anon, authenticated;

grant all on public.event_polls to service_role;
grant all on public.event_poll_slots to service_role;
grant all on public.event_poll_responses to service_role;

-- ---------------------------------------------------------------------
-- Fonctions d'accès public, toutes SECURITY DEFINER : elles contournent
-- la RLS mais vérifient le token à chaque appel.
-- ---------------------------------------------------------------------

-- Création : token fourni par le client (uuid), titre et créneaux
-- validés côté serveur. Renvoie l'id de l'événement.
create or replace function public.create_event_poll(
  p_token text,
  p_title text,
  p_slots jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_poll_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_slot jsonb;
  v_position integer := 0;
begin
  if p_token is null or p_token !~ '^[0-9a-fA-F-]{32,64}$' then
    raise exception 'token invalide';
  end if;
  if char_length(v_title) < 2 or char_length(v_title) > 120 then
    raise exception 'titre invalide';
  end if;
  if p_slots is null or jsonb_typeof(p_slots) <> 'array'
     or jsonb_array_length(p_slots) < 1
     or jsonb_array_length(p_slots) > 30 then
    raise exception 'créneaux invalides';
  end if;

  insert into public.event_polls (token, title)
  values (p_token, v_title)
  returning id into v_poll_id;

  for v_slot in select * from jsonb_array_elements(p_slots) loop
    v_position := v_position + 1;
    if char_length(btrim(coalesce(v_slot ->> 'label', ''))) < 1
       or char_length(btrim(coalesce(v_slot ->> 'label', ''))) > 120 then
      raise exception 'libellé de créneau invalide';
    end if;
    insert into public.event_poll_slots
      (poll_id, position, label, event_date)
    values (
      v_poll_id,
      v_position,
      btrim(v_slot ->> 'label'),
      nullif(v_slot ->> 'event_date', '')::date
    );
  exception
    when others then
      -- Un créneau invalide annule toute la création.
      delete from public.event_polls where id = v_poll_id;
      raise;
  end loop;

  return v_poll_id;
end;
$$;

-- Lecture publique : événement + créneaux + toutes les réponses.
-- Renvoie null si le token est inconnu.
create or replace function public.get_event_poll(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'created_at', p.created_at,
    'slots', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'position', s.position,
          'label', s.label,
          'event_date', s.event_date
        ) order by s.position
      )
      from public.event_poll_slots s
      where s.poll_id = p.id
    ), '[]'::jsonb),
    'responses', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'slot_id', r.slot_id,
          'respondent_id', r.respondent_id,
          'name', r.name,
          'status', r.status,
          'guests', r.guests
        )
      )
      from public.event_poll_responses r
      where r.poll_id = p.id
    ), '[]'::jsonb)
  )
  into v_result
  from public.event_polls p
  where p.token = p_token;

  return v_result;
end;
$$;

-- Réponse : upsert par (slot_id, respondent_id). Le slot doit
-- appartenir à l'événement désigné par le token.
create or replace function public.save_event_poll_response(
  p_token text,
  p_slot_id uuid,
  p_respondent_id uuid,
  p_name text,
  p_status text,
  p_guests integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_poll_id uuid;
  v_name text := btrim(coalesce(p_name, ''));
begin
  select id into v_poll_id
  from public.event_polls
  where token = p_token;

  if v_poll_id is null then
    return jsonb_build_object('ok', false, 'message', 'Événement introuvable.');
  end if;
  if not exists (
    select 1 from public.event_poll_slots
    where id = p_slot_id and poll_id = v_poll_id
  ) then
    return jsonb_build_object('ok', false, 'message', 'Créneau invalide.');
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 40 then
    return jsonb_build_object('ok', false, 'message', 'Indique ton prénom.');
  end if;
  if p_status not in ('present', 'absent') then
    return jsonb_build_object('ok', false, 'message', 'Réponse invalide.');
  end if;

  insert into public.event_poll_responses
    (poll_id, slot_id, respondent_id, name, status, guests)
  values
    (v_poll_id, p_slot_id, p_respondent_id, v_name, p_status,
     greatest(0, least(50, coalesce(p_guests, 0))))
  on conflict (slot_id, respondent_id) do update
    set name = excluded.name,
        status = excluded.status,
        guests = excluded.guests,
        updated_at = now();

  return jsonb_build_object('ok', true);
end;
$$;

-- Retrait : supprime uniquement la réponse du respondent_id fourni.
create or replace function public.delete_event_poll_response(
  p_token text,
  p_slot_id uuid,
  p_respondent_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_poll_id uuid;
begin
  select id into v_poll_id
  from public.event_polls
  where token = p_token;

  if v_poll_id is null then
    return jsonb_build_object('ok', false, 'message', 'Événement introuvable.');
  end if;

  delete from public.event_poll_responses
  where poll_id = v_poll_id
    and slot_id = p_slot_id
    and respondent_id = p_respondent_id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.create_event_poll(text, text, jsonb)
  from public;
revoke all on function public.get_event_poll(text) from public;
revoke all on function public.save_event_poll_response(text, uuid, uuid, text, text, integer)
  from public;
revoke all on function public.delete_event_poll_response(text, uuid, uuid)
  from public;

grant execute on function public.create_event_poll(text, text, jsonb)
  to anon, authenticated, service_role;
grant execute on function public.get_event_poll(text)
  to anon, authenticated, service_role;
grant execute on function public.save_event_poll_response(text, uuid, uuid, text, text, integer)
  to anon, authenticated, service_role;
grant execute on function public.delete_event_poll_response(text, uuid, uuid)
  to anon, authenticated, service_role;
