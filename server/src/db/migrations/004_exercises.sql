-- Milestone 5: creating exercises, practising them, and grading.

-- A request for exercises and its progress (E1, E9, E10).
create table exercise_sets (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  course_id uuid not null,
  topic_ids uuid[] not null default '{}',
  material_ids uuid[] not null default '{}',
  types text[] not null default '{}',
  difficulty text not null,
  count integer not null,
  from_message_id uuid,
  stop_at timestamptz,
  retry_at timestamptz,
  status text not null default 'queued',
  files_read boolean not null default false,
  written integer not null default 0,
  checked integer not null default 0,
  ready integer not null default 0,
  error text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index exercise_sets_seq on exercise_sets (user_id, seq);

-- One exercise with its solution (E3; SPEC, Exercise format).
create table exercises (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  course_id uuid not null,
  set_id uuid not null,
  topic_id uuid,
  type text not null,
  difficulty text not null,
  prompt text not null,
  options jsonb,
  solution jsonb not null,
  rubric jsonb not null,
  points double precision not null,
  source_page_ids uuid[] not null default '{}',
  status text not null default 'ready',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index exercises_seq on exercises (user_id, seq);
create index exercises_set on exercises (set_id);

-- One answer to one exercise. Attempts are only added (sync rule 4).
create table attempts (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  exercise_id uuid not null,
  course_id uuid not null,
  exam_run_id uuid,
  answer jsonb not null,
  has_photo boolean not null default false,
  self_score double precision,
  ai_score double precision,
  override_score double precision,
  feedback jsonb,
  grading_status text not null,
  max_points double precision not null,
  -- Server only: the type of the photo of a handwritten answer, once it has arrived.
  photo_mime text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index attempts_seq on attempts (user_id, seq);

alter table jobs add column set_id uuid, add column attempt_id uuid;
