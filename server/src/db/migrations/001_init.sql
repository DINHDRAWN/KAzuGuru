-- Milestone 2: the account, devices, the synced tables of milestone 1 and the activity log.
-- Every change to a synced row takes the next number of change_seq, so devices can fetch
-- everything that changed after the last number they saw.

create sequence change_seq;

create table accounts (
  id uuid primary key,
  login text not null,
  password_hash text not null,
  password_set_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index accounts_login on accounts (lower(login));

create table devices (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  name text not null,
  kind text not null,
  session_hash text unique,
  session_created_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table courses (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  name text not null,
  language text not null,
  exam_date date,
  archived boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index courses_seq on courses (user_id, seq);

create table topics (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  course_id uuid not null,
  name text not null,
  position double precision not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index topics_seq on topics (user_id, seq);

-- user_id is empty for server events before the account exists. device_id has no foreign key:
-- a wrong password can come from a device that never logged in.
create table activity (
  id uuid primary key,
  user_id uuid references accounts (id) on delete cascade,
  event text not null,
  is_problem boolean not null,
  device_id uuid,
  device_name text,
  detail text,
  happened_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index activity_seq on activity (seq);
create index activity_happened on activity (happened_at);

-- Small facts the server keeps for itself, such as when the last backup ran.
create table server_state (
  key text primary key,
  value text not null
);
