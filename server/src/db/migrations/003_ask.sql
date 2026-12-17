-- Milestone 4: questions and answers in Ask, and searching pages.

create table messages (
  id uuid primary key,
  user_id uuid not null references accounts (id) on delete cascade,
  course_id uuid not null,
  conversation_id uuid not null,
  role text not null,
  text text not null,
  material_ids uuid[] not null default '{}',
  page_id uuid,
  reply_to uuid,
  outcome text,
  sources jsonb not null default '[]',
  saved boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  field_times jsonb not null default '{}',
  seq bigint not null default nextval('change_seq')
);
create index messages_seq on messages (user_id, seq);
create index messages_conversation on messages (conversation_id, created_at);
-- One answer per question, even if its job runs twice.
create unique index messages_one_answer on messages (reply_to) where role = 'assistant';

-- The question a job answers.
alter table jobs add column message_id uuid;

-- SPEC, Architecture: Postgres full-text search, in German and English. Server only.
alter table pages
  add column search_en tsvector generated always as (to_tsvector('english', text)) stored,
  add column search_de tsvector generated always as (to_tsvector('german', text)) stored;
create index pages_search_en on pages using gin (search_en);
create index pages_search_de on pages using gin (search_de);
