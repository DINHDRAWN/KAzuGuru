-- E11: a practice set has a title the user can change ("Exercises 3"). A mock exam's set has none;
-- the exam has its own title (M6).
alter table exercise_sets add column title text;

-- Sets made before: numbered in the order they were made; flashcards are named after their summary.
-- The title is stamped like a server change, so it reaches every device with the next sync.
with stamped as (
  select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '#00000000-0000-0000-0000-000000000000' as stamp
),
named as (
  select s.id,
    case
      when s.from_summary_id is not null then left('Flashcards: ' || coalesce(m.title, 'Summary'), 120)
      else 'Exercises ' || row_number() over (
        partition by s.user_id, s.course_id, (s.from_summary_id is null) order by s.created_at, s.id)
    end as title
  from exercise_sets s
  left join summaries m on m.id = s.from_summary_id
  where s.kind = 'practice'
)
update exercise_sets s
   set title = named.title,
       field_times = s.field_times || jsonb_build_object('title', stamped.stamp),
       seq = nextval('change_seq')
  from named, stamped
 where s.id = named.id;
