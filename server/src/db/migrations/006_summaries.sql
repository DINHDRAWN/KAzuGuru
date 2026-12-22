-- Milestone 9: summaries in Ask (S1–S7) and flashcards made from them.

-- A summary answers a question in Ask; that question gets no answer in messages.
create table summaries (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  course_id uuid not null,
  conversation_id uuid not null,
  reply_to uuid not null,
  title text not null,
  material_ids uuid[] not null default '{}',
  -- writing, ready, stopped or failed
  status text not null default 'writing',
  pages_total integer not null default 0,
  pages_read integer not null default 0,
  -- The batch being read: "Reading pages 41–80 of 112".
  reading_from integer,
  reading_to integer,
  -- Pages of a batch that failed twice (S6).
  missing_pages uuid[] not null default '{}',
  sections jsonb not null default '[]',
  sources jsonb not null default '[]',
  saved boolean not null default true,
  error text,
  -- Set by a device: Stop keeps the finished part (S2); Continue reads what is left (S6).
  stop_at timestamptz,
  retry_at timestamptz,
  -- Server only, never sent to devices: what each entry holds, the pages in reading order, and
  -- the place in them.
  plan jsonb,
  page_ids uuid[] not null default '{}',
  next_index integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index summaries_seq on summaries (user_id, seq);
create index summaries_conversation on summaries (conversation_id, created_at);
-- One summary per question, even if its job runs twice.
create unique index summaries_one_per_question on summaries (reply_to);

-- S7: flashcards made on a device from a summary's terms.
alter table exercise_sets add column from_summary_id uuid;

-- The summary a job writes.
alter table jobs add column summary_id uuid;
