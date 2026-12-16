-- Milestone 3: uploaded files, their pages, matching pages to topics, server jobs and AI spending.

-- The monthly AI limit of the account; empty means the default from AI_MONTHLY_LIMIT_EUR.
alter table accounts add column ai_limit_eur double precision;

create table materials (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  course_id uuid not null,
  name text not null,
  kind text not null,
  topic_ids uuid[] not null default '{}',
  size bigint not null,
  mime text not null,
  status text not null default 'uploading',
  step text not null default 'upload',
  progress_done integer not null default 0,
  progress_total integer not null default 0,
  page_count integer not null default 0,
  error text,
  estimate_eur double precision,
  approved_at timestamptz,
  retry_at timestamptz,
  -- Server only, never sent to devices:
  received bigint not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index materials_seq on materials (user_id, seq);

create table pages (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  material_id uuid not null references materials (id) on delete cascade,
  course_id uuid not null,
  page_number integer not null,
  text text not null default '',
  has_image boolean not null default false,
  read_by_ai boolean not null default false,
  topic_ids uuid[] not null default '{}',
  -- Server only: the page has been matched to the file's topics.
  labelled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq'),
  unique (material_id, page_number)
);
create index pages_seq on pages (user_id, seq);

-- SPEC, Data model: which page covers which topic. Mirrored in pages.topic_ids for the devices.
create table page_topics (
  page_id uuid not null references pages (id) on delete cascade,
  topic_id uuid not null,
  primary key (page_id, topic_id)
);

-- Server work in progress. It survives restarts: unfinished jobs continue where they stopped.
create table jobs (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  kind text not null,
  material_id uuid,
  topic_id uuid,
  status text not null default 'queued',
  progress integer not null default 0,
  error text,
  attempts integer not null default 0,
  run_after timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index jobs_queue on jobs (status, run_after);

-- The cost of each AI call, in euros. A call first reserves its largest possible cost; the actual
-- cost replaces it when the answer arrives, so calls at the same time cannot pass the limit together.
create table ai_usage (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  purpose text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost double precision not null,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ai_usage_month on ai_usage (user_id, created_at);

-- Monthly totals for the AI spending screen; synced to the devices, which may change only the limit.
create table ai_budgets (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  month text not null,
  limit_eur double precision not null,
  spent_eur double precision not null default 0,
  spent_by_purpose jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq'),
  unique (user_id, month)
);
create index ai_budgets_seq on ai_budgets (user_id, seq);
