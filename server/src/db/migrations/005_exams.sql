-- Milestone 6: mock exams.

alter table exercise_sets
  add column kind text not null default 'practice',
  add column duration_minutes integer,
  add column total_points integer,
  -- Server only: a mock exam's plan, its questions by type, points and focus.
  add column plan jsonb;

-- A mock exam (M1). It has the id of the set that made it.
create table exams (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  course_id uuid not null,
  set_id uuid not null,
  title text not null,
  duration_minutes integer not null,
  total_points double precision not null,
  exercise_ids uuid[] not null default '{}',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index exams_seq on exams (user_id, seq);

-- One sitting of a mock exam; answers are kept in draft_answers until it is handed in.
create table exam_runs (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  exam_id uuid not null,
  course_id uuid not null,
  started_at timestamptz not null,
  draft_answers jsonb not null default '{"answers": {}, "marked": []}',
  handed_in_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index exam_runs_seq on exam_runs (user_id, seq);
