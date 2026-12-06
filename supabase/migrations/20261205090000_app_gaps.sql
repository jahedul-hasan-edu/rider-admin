-- Endpoints the mobile apps already call (passenger gaps B4–B7, B9, B13; driver gap G5).

-- ---------------------------------------------------------------------------
-- Consent (B13)
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column terms_version text,
  add column terms_accepted_at timestamptz,
  add constraint chk_profiles_terms_version check (terms_version is null or length(btrim(terms_version)) between 1 and 40);

create function api.record_consent(p_terms_version text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    perform private.raise_error('UNAUTHENTICATED');
  end if;
  if p_terms_version is null or length(btrim(p_terms_version)) not between 1 and 40 then
    perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"terms_version","message":"Send the terms version."}]}');
  end if;
  update public.profiles set terms_version = btrim(p_terms_version), terms_accepted_at = now(), updated_at = now()
  where id = auth.uid();
  if not found then
    perform private.raise_error('NOT_FOUND');
  end if;
  return jsonb_build_object('terms_version', btrim(p_terms_version));
end $$;

-- ---------------------------------------------------------------------------
-- Notification preferences (B4). Safety messages are always sent.
-- ---------------------------------------------------------------------------
create table public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  ride boolean not null default true,
  support boolean not null default true,
  offers boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
alter table public.notification_preferences force row level security;
revoke all on public.notification_preferences from public, anon, authenticated;

create function api.get_notification_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.notification_preferences;
begin
  if auth.uid() is null then
    perform private.raise_error('UNAUTHENTICATED');
  end if;
  select * into v from public.notification_preferences where user_id = auth.uid();
  return jsonb_build_object('ride', coalesce(v.ride, true), 'support', coalesce(v.support, true),
                            'offers', coalesce(v.offers, true), 'safety', true);
end $$;

create function api.set_notification_preferences(p_ride boolean, p_support boolean, p_offers boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    perform private.raise_error('UNAUTHENTICATED');
  end if;
  if p_ride is null or p_support is null or p_offers is null then
    perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"ride","message":"Send every preference."}]}');
  end if;
  insert into public.notification_preferences (user_id, ride, support, offers) values (auth.uid(), p_ride, p_support, p_offers)
  on conflict (user_id) do update set ride = excluded.ride, support = excluded.support, offers = excluded.offers, updated_at = now();
  return api.get_notification_preferences();
end $$;

-- ---------------------------------------------------------------------------
-- Saved places (B6). One home and one office per passenger; up to 20 places.
-- ---------------------------------------------------------------------------
create table public.saved_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  name text,
  label text not null,
  subtitle text,
  point extensions.geography(Point, 4326) not null,
  driver_note text,
  suggest_mornings boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_saved_places_kind check (kind in ('home', 'office', 'other')),
  constraint chk_saved_places_name check (name is null or length(btrim(name)) between 1 and 40),
  constraint chk_saved_places_label check (length(btrim(label)) between 1 and 200),
  constraint chk_saved_places_subtitle check (subtitle is null or length(subtitle) <= 200),
  constraint chk_saved_places_note check (driver_note is null or length(driver_note) <= 300)
);
create index idx_saved_places_user on public.saved_places (user_id, created_at);
create unique index uq_saved_places_home_office on public.saved_places (user_id, kind) where kind in ('home', 'office');
alter table public.saved_places enable row level security;
alter table public.saved_places force row level security;
revoke all on public.saved_places from public, anon, authenticated;

create function private.saved_place_json(p public.saved_places) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'kind', p.kind, 'name', p.name, 'label', p.label, 'subtitle', p.subtitle,
    'lat', extensions.st_y(p.point::extensions.geometry), 'lng', extensions.st_x(p.point::extensions.geometry),
    'driver_note', p.driver_note, 'suggest_mornings', p.suggest_mornings);
$$;

create function api.list_saved_places() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('passenger');
  return (select coalesce(jsonb_agg(private.saved_place_json(p) order by p.created_at), '[]')
          from public.saved_places p where p.user_id = auth.uid());
end $$;

create function api.save_place(
  p_kind text, p_name text, p_label text, p_subtitle text, p_lat double precision, p_lng double precision,
  p_driver_note text, p_suggest_mornings boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.saved_places;
  v_point extensions.geography;
begin
  perform private.require_role('passenger');
  if p_kind is null or p_kind not in ('home', 'office', 'other') then
    perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"kind","message":"Choose home, office or other."}]}');
  end if;
  if p_label is null or length(btrim(p_label)) not between 1 and 200 then
    perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"label","message":"Enter an address."}]}');
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"lat","message":"Send a valid location."}]}');
  end if;
  v_point := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;

  if p_kind in ('home', 'office') then
    -- Home and office are replaced, not duplicated.
    insert into public.saved_places (user_id, kind, name, label, subtitle, point, driver_note, suggest_mornings)
    values (auth.uid(), p_kind, null, btrim(p_label), nullif(btrim(p_subtitle), ''), v_point, nullif(btrim(p_driver_note), ''),
            coalesce(p_suggest_mornings, false))
    on conflict (user_id, kind) where kind in ('home', 'office') do update set
      label = excluded.label, subtitle = excluded.subtitle, point = excluded.point, driver_note = excluded.driver_note,
      suggest_mornings = excluded.suggest_mornings, updated_at = now()
    returning * into v;
  else
    if (select count(*) from public.saved_places where user_id = auth.uid()) >= 20 then
      perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"kind","message":"You can save up to 20 places."}]}');
    end if;
    insert into public.saved_places (user_id, kind, name, label, subtitle, point, driver_note, suggest_mornings)
    values (auth.uid(), 'other', nullif(btrim(p_name), ''), btrim(p_label), nullif(btrim(p_subtitle), ''), v_point,
            nullif(btrim(p_driver_note), ''), coalesce(p_suggest_mornings, false))
    returning * into v;
  end if;
  return private.saved_place_json(v);
end $$;

create function api.remove_saved_place(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role('passenger');
  delete from public.saved_places where id = p_id and user_id = auth.uid();
  return jsonb_build_object('removed', found);
end $$;

-- ---------------------------------------------------------------------------
-- Trusted contacts (B7). Up to 5 per passenger.
-- ---------------------------------------------------------------------------
create table public.trusted_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  phone text not null,
  created_at timestamptz not null default now(),
  constraint chk_trusted_contacts_name check (length(btrim(name)) between 1 and 80),
  constraint chk_trusted_contacts_phone check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  constraint uq_trusted_contacts_phone unique (user_id, phone)
);
alter table public.trusted_contacts enable row level security;
alter table public.trusted_contacts force row level security;
revoke all on public.trusted_contacts from public, anon, authenticated;

create function api.list_trusted_contacts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('passenger');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone) order by c.created_at), '[]')
          from public.trusted_contacts c where c.user_id = auth.uid());
end $$;

create function api.add_trusted_contact(p_name text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.trusted_contacts;
begin
  perform private.require_role('passenger');
  if p_name is null or length(btrim(p_name)) not between 1 and 80 then
    perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"name","message":"Enter a name."}]}');
  end if;
  if p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"phone","message":"Enter the number with country code, like +8801…"}]}');
  end if;
  select * into v from public.trusted_contacts where user_id = auth.uid() and phone = p_phone;
  if found then
    update public.trusted_contacts set name = btrim(p_name) where id = v.id returning * into v;
  else
    if (select count(*) from public.trusted_contacts where user_id = auth.uid()) >= 5 then
      perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"phone","message":"You can add up to 5 contacts."}]}');
    end if;
    insert into public.trusted_contacts (user_id, name, phone) values (auth.uid(), btrim(p_name), p_phone) returning * into v;
  end if;
  return jsonb_build_object('id', v.id, 'name', v.name, 'phone', v.phone);
end $$;

create function api.remove_trusted_contact(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role('passenger');
  delete from public.trusted_contacts where id = p_id and user_id = auth.uid();
  return jsonb_build_object('removed', found);
end $$;

-- ---------------------------------------------------------------------------
-- Current ride (B9): the newest request that is still searching or has a live trip.
-- ---------------------------------------------------------------------------
create function api.current_ride() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_role('passenger');
  select r.id into v_id
  from public.ride_requests r
  left join public.trips t on t.request_id = r.id
  where r.passenger_id = auth.uid()
    and (r.status in ('requested', 'searching')
         or (r.status = 'matched' and t.status in ('driver_assigned', 'driver_arriving', 'arrived', 'in_progress')))
  order by r.requested_at desc
  limit 1;
  return case when v_id is null then null else api.get_ride(v_id) end;
end $$;

-- ---------------------------------------------------------------------------
-- Trip sharing (B5). The token is returned once; only its hash is stored.
-- ---------------------------------------------------------------------------
alter table public.trips add column share_expires_at timestamptz;

create function api.create_trip_share(p_trip_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.trips;
  v_token text;
begin
  perform private.require_role('passenger');
  select * into t from public.trips where id = p_trip_id and passenger_id = auth.uid();
  if not found then
    perform private.raise_error('NOT_FOUND');
  end if;
  if t.status not in ('driver_assigned', 'driver_arriving', 'arrived', 'in_progress') then
    perform private.raise_error('VALIDATION_FAILED', '{"fields":[{"path":"trip_id","message":"Only an active trip can be shared."}]}');
  end if;
  v_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  update public.trips set share_token_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
    share_expires_at = now() + interval '6 hours', updated_at = now()
  where id = t.id;
  return jsonb_build_object('trip_id', t.id, 'token', v_token);
end $$;

-- Public read for the tracking page: no names, phones or exact pickup; the link stops working when the trip ends.
create function api.get_shared_trip(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{20,64}$' then
    return null;
  end if;
  select jsonb_build_object(
    'status', t.status, 'destination_label', r.destination_label,
    'driver_first_name', split_part(dp.full_name, ' ', 1),
    'vehicle', jsonb_build_object('registration_number', v.registration_number, 'make', v.make, 'model', v.model, 'color', v.color),
    'location', (select jsonb_build_object('lat', extensions.st_y(l.location::extensions.geometry),
                                           'lng', extensions.st_x(l.location::extensions.geometry), 'updated_at', l.updated_at)
                 from public.driver_live_locations l where l.driver_id = t.driver_id),
    'updated_at', t.updated_at) into v
  from public.trips t
  join public.ride_requests r on r.id = t.request_id
  join public.driver_profiles d on d.id = t.driver_id
  join public.profiles dp on dp.id = d.user_id
  join public.vehicles v on v.id = t.vehicle_id
  where t.share_token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    and t.share_expires_at > now()
    and t.status in ('driver_assigned', 'driver_arriving', 'arrived', 'in_progress');
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Driver trip history (G5): finished trips, newest first.
-- ---------------------------------------------------------------------------
create function api.driver_trips(p_limit integer default 30, p_cursor text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
  v_ts timestamptz;
  v_id uuid;
  v_rows jsonb;
begin
  perform private.require_role('driver');
  if p_cursor is not null then
    v_ts := split_part(p_cursor, '|', 1)::timestamptz;
    v_id := split_part(p_cursor, '|', 2)::uuid;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'status', x.status, 'accepted_at', x.accepted_at, 'completed_at', x.completed_at,
      'cancelled_at', x.cancelled_at, 'final_fare', x.final_fare, 'estimated_fare', r.estimated_fare, 'currency', 'BDT',
      'payment_method', x.payment_method, 'pickup_label', r.pickup_label, 'destination_label', r.destination_label,
      'net_earning', (select sum(e.net_earning) from public.driver_earnings e where e.trip_id = x.id),
      'created_at', x.accepted_at) order by x.accepted_at desc, x.id desc), '[]') into v_rows
  from (select t.* from public.trips t
        where t.driver_id = private.my_driver_id()
          and t.status in ('completed', 'cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_admin', 'failed')
          and (v_ts is null or (t.accepted_at, t.id) < (v_ts, v_id))
        order by t.accepted_at desc, t.id desc limit v_limit + 1) x
  join public.ride_requests r on r.id = x.request_id;
  return private.page_rows(v_rows, v_limit);
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function private.saved_place_json(public.saved_places) from public, anon, authenticated;
revoke execute on all functions in schema api from public, anon;
grant execute on function
  api.record_consent(text), api.get_notification_preferences(), api.set_notification_preferences(boolean, boolean, boolean),
  api.list_saved_places(), api.save_place(text, text, text, text, double precision, double precision, text, boolean),
  api.remove_saved_place(uuid), api.list_trusted_contacts(), api.add_trusted_contact(text, text), api.remove_trusted_contact(uuid),
  api.current_ride(), api.create_trip_share(uuid), api.driver_trips(integer, text)
to authenticated;
-- Only the server reads shared trips (the /share/{token} page, with the secret key); never anon or signed-in users.
revoke execute on function api.get_shared_trip(text) from public, anon, authenticated;
grant execute on function api.get_shared_trip(text) to service_role;
