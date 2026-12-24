-- C6: each course has one of 10 icons and one of 7 colours, which sync like its name.
alter table courses add column if not exists icon text;
alter table courses add column if not exists color text;

-- Courses made before get the book icon and different colours, in the order they were made (the
-- ones not deleted first). The server decides this once, so all devices agree. The values are
-- stamped like a server change, so they reach every device with the next sync; an app from before
-- milestone 10 stores them and leaves them alone. Only courses without a look are touched, so this
-- can run again (the tests do that for courses written the old way).
with stamped as (
  select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '#00000000-0000-0000-0000-000000000000' as stamp
),
ordered as (
  select id, row_number() over (partition by user_id order by deleted_at is not null, created_at, id) as n
  from courses
  where icon is null or color is null
)
update courses c
   set icon = coalesce(c.icon, 'book'),
       color = coalesce(c.color, (array['blue', 'teal', 'green', 'yellow', 'violet', 'pink', 'grey'])[(ordered.n - 1) % 7 + 1]),
       field_times = c.field_times || jsonb_strip_nulls(jsonb_build_object(
         'icon', case when c.icon is null then stamped.stamp end,
         'color', case when c.color is null then stamped.stamp end)),
       seq = nextval('change_seq')
  from ordered, stamped
 where c.id = ordered.id;
