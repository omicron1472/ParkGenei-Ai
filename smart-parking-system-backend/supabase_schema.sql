-- Smart Parking System: Supabase Postgres schema (CORRECTED)
-- Aligned with existing Mongoose models.
-- Run in the Supabase SQL editor.

create extension if not exists postgis;
create extension if not exists btree_gist;

----------------------------------------------------------------------
-- USERS
----------------------------------------------------------------------
create table users (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  name text not null,
  email text unique not null,
  phone text unique,
  password_hash text,
  google_id text,
  role text not null default 'user'
    check (role in ('user','staff','admin')),
  verified boolean not null default false,
  otp text,
  otp_expiry timestamptz,
  reset_token text,
  reset_token_expiry timestamptz,
  profile_image text,
  total_bookings int not null default 0,
  total_money_spent numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

----------------------------------------------------------------------
-- VEHICLES
----------------------------------------------------------------------
create table vehicles (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  user_id uuid not null references users(id) on delete cascade,
  plate text not null,
  vehicle_type text not null
    check (vehicle_type in ('twoWheeler','fourWheeler','threeWheeler','heavyVehicle')),
  fuel_type text not null
    check (fuel_type in ('Petrol','Diesel','CNG','Electric','Hybrid')),
  make text not null,
  model text not null,
  category text,
  connector text,
  battery_capacity_kwh numeric check (battery_capacity_kwh between 1 and 200),
  range_km numeric check (range_km between 1 and 1000),
  color text,
  nickname text check (length(nickname) <= 30),
  is_primary boolean not null default false,
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, plate)
);

-- Only one primary vehicle per user (among active vehicles)
create unique index one_primary_vehicle_per_user
  on vehicles (user_id) where (is_primary and is_active);

-- Unique plate among active vehicles (cross-user)
create unique index unique_active_plate
  on vehicles (plate) where (is_active);

create index vehicles_user_active_idx
  on vehicles (user_id, is_active);

----------------------------------------------------------------------
-- PARKING LOTS
----------------------------------------------------------------------
create table parking_lots (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  name text not null,
  address text,
  city text not null,
  location geography(Point, 4326) not null,
  total_slots int not null default 0,
  slots_two_wheeler int not null default 0,
  slots_three_wheeler int not null default 0,
  slots_four_wheeler int not null default 0,
  slots_heavy_vehicle int not null default 0,
  hourly_rate numeric not null default 50,
  price_per_hour_two numeric,
  price_per_hour_four numeric,
  max_hours int not null default 24,
  overstay_fine_per_hour numeric not null default 100,
  ev_charging_available boolean not null default false,
  ev_total_chargers int not null default 0,
  ev_charger_types jsonb not null default '[]',
  ev_pricing_model text default 'perHour'
    check (ev_pricing_model in ('perHour','perKwh')),
  ev_rate numeric not null default 0,
  amenities text[] default '{}',
  created_by uuid references users(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index parking_lots_location_gix
  on parking_lots using gist (location);
create index parking_lots_ev_idx
  on parking_lots (ev_charging_available) where ev_charging_available;

----------------------------------------------------------------------
-- SLOTS  (created before bookings; current_booking_id FK added via ALTER below)
----------------------------------------------------------------------
create table slots (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  lot_id uuid not null references parking_lots(id) on delete cascade,
  slot_number text not null,
  vehicle_type text not null
    check (vehicle_type in ('twoWheeler','fourWheeler','threeWheeler','heavyVehicle')),
  status text not null default 'available'
    check (status in ('available','occupied','reserved','maintenance')),
  is_ev_charger boolean not null default false,
  connector_type text,
  charger_power_kw numeric,
  charger_status text default 'available'
    check (charger_status in ('available','inUse','outOfOrder')),
  current_booking_id uuid,  -- FK added after bookings table exists
  last_occupied_by uuid references users(id) on delete set null,
  last_occupied_time timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lot_id, slot_number)
);

create index slots_lot_idx on slots (lot_id);
create index slots_lot_ev_status_idx on slots (lot_id, is_ev_charger, status);

----------------------------------------------------------------------
-- BOOKINGS
----------------------------------------------------------------------
create table bookings (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  booking_id text unique not null
    default ('BK-' || extract(epoch from now())::bigint::text),
  user_id uuid not null references users(id),
  vehicle_id uuid references vehicles(id),
  lot_id uuid not null references parking_lots(id),
  slot_id uuid not null references slots(id),
  vehicle_type text not null
    check (vehicle_type in ('twoWheeler','fourWheeler','threeWheeler','heavyVehicle')),
  vehicle_number text not null,
  vehicle_snapshot jsonb,
  requires_charging boolean not null default false,
  charging_slot_id uuid references slots(id),
  start_time timestamptz not null,
  end_time timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending','confirmed','parked','completed','cancelled','overdue')),
  amount numeric not null default 0,
  fine_amount numeric not null default 0,
  total_paid numeric not null default 0,
  fine_paid boolean not null default false,
  payment_status text not null default 'pending'
    check (payment_status in ('pending','completed','failed')),
  payment_method text default 'qr',
  transaction_id text,
  razorpay_order_id text,
  razorpay_payment_id text,
  qr_code text,
  verification_token text,
  is_parked boolean not null default false,
  entry_time timestamptz,
  exit_time timestamptz,
  staff_verification_id uuid references users(id),
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  constraint no_overlapping_bookings exclude using gist (
    slot_id with =,
    tstzrange(start_time, end_time) with &&
  ) where (status in ('pending','confirmed','parked','overdue'))
);

-- Now add the deferred FK from slots → bookings
alter table slots
  add constraint slots_current_booking_fk
  foreign key (current_booking_id) references bookings(id)
  on delete set null
  deferrable initially deferred;

create index bookings_user_idx on bookings (user_id, created_at desc);
create index bookings_lot_time_idx on bookings (lot_id, start_time);
create index bookings_status_idx on bookings (status);
create index bookings_vehicle_status_idx
  on bookings (vehicle_id, status, start_time, end_time);
create index bookings_vehicle_number_idx
  on bookings (vehicle_number, status, start_time, end_time);

----------------------------------------------------------------------
-- PAYMENTS
----------------------------------------------------------------------
create table payments (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  transaction_id text unique not null
    default ('TXN-' || extract(epoch from now())::bigint::text),
  booking_id uuid not null references bookings(id) on delete cascade,
  user_id uuid not null references users(id),
  amount numeric not null check (amount >= 0),
  payment_type text not null default 'booking'
    check (payment_type in ('booking','fine','extension')),
  payment_method text default 'qr'
    check (payment_method in ('qr','card','upi','wallet')),
  currency text not null default 'INR',
  provider text default 'razorpay',
  provider_order_id text,
  provider_payment_id text,
  qr_code_data text,
  description text default '',
  status text not null default 'pending'
    check (status in ('pending','completed','failed','refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index payments_booking_idx on payments (booking_id);
create index payments_user_idx on payments (user_id, created_at desc);
create index payments_status_idx on payments (status);

----------------------------------------------------------------------
-- FEEDBACK
----------------------------------------------------------------------
create table feedback (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  user_id uuid not null references users(id) on delete set null,
  lot_id uuid references parking_lots(id) on delete set null,
  name text not null,
  email text not null,
  subject text not null,
  rating int check (rating between 1 and 5),
  message text not null,
  status text not null default 'pending'
    check (status in ('pending','reviewed','resolved')),
  created_at timestamptz not null default now()
);

----------------------------------------------------------------------
-- TRAFFIC STATS
----------------------------------------------------------------------
create table traffic_stats (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  lot_id uuid not null references parking_lots(id) on delete cascade,
  vehicle_type text not null,
  day_of_week int not null check (day_of_week between 0 and 6),
  hour int not null check (hour between 0 and 23),
  avg_occupancy numeric not null default 0,
  avg_bookings numeric not null default 0,
  sample_count int not null default 0,
  updated_at timestamptz not null default now(),
  unique (lot_id, vehicle_type, day_of_week, hour)
);

----------------------------------------------------------------------
-- TRIGGERS: auto-update updated_at
----------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger users_updated    before update on users        for each row execute function set_updated_at();
create trigger vehicles_updated before update on vehicles     for each row execute function set_updated_at();
create trigger lots_updated     before update on parking_lots for each row execute function set_updated_at();
create trigger slots_updated    before update on slots        for each row execute function set_updated_at();
create trigger bookings_updated before update on bookings     for each row execute function set_updated_at();
create trigger payments_updated before update on payments     for each row execute function set_updated_at();

----------------------------------------------------------------------
-- FUNCTIONS
----------------------------------------------------------------------

-- Nearby lots (replaces $near / locationUtil.findNearestParking)
create or replace function nearby_lots(lat float8, lng float8, radius_m float8)
returns table (
  id uuid, name text, address text, city text,
  lat float8, lng float8,
  hourly_rate numeric,
  price_per_hour_two numeric, price_per_hour_four numeric,
  ev_charging_available boolean,
  distance_m float8
)
language sql stable as $$
  select p.id, p.name, p.address, p.city,
         st_y(p.location::geometry), st_x(p.location::geometry),
         p.hourly_rate,
         p.price_per_hour_two, p.price_per_hour_four,
         p.ev_charging_available,
         st_distance(p.location, st_point(lng, lat)::geography)
  from parking_lots p
  where p.is_active
    and st_dwithin(p.location, st_point(lng, lat)::geography, radius_m)
  order by st_distance(p.location, st_point(lng, lat)::geography);
$$;

-- Slots free for a time window
create or replace function available_slots(
  p_lot uuid, p_vehicle_type text,
  p_start timestamptz, p_end timestamptz
)
returns setof slots
language sql stable as $$
  select s.* from slots s
  where s.lot_id = p_lot
    and s.vehicle_type = p_vehicle_type
    and s.is_active
    and s.status not in ('maintenance')
    and not exists (
      select 1 from bookings b
      where b.slot_id = s.id
        and b.status in ('pending','confirmed','parked','overdue')
        and tstzrange(b.start_time, b.end_time) && tstzrange(p_start, p_end)
    );
$$;

----------------------------------------------------------------------
-- ROW LEVEL SECURITY (locked down; backend uses service role key)
----------------------------------------------------------------------
alter table users enable row level security;
alter table vehicles enable row level security;
alter table parking_lots enable row level security;
alter table slots enable row level security;
alter table bookings enable row level security;
alter table payments enable row level security;
alter table feedback enable row level security;
alter table traffic_stats enable row level security;

