import { beforeEach, describe, expect, it } from 'vitest';
import { stamp, type Course } from '@kazuguru/shared';
import { createCourse, getCourse, updateCourse } from '../db/courses.ts';
import { db } from '../db/db.ts';
import { applyPulled } from './engine.ts';

const OTHER_DEVICE = '99999999-9999-4999-8999-999999999999';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

function fromServer(course: Course, changes: Partial<Course>, at: string): Course {
  const fieldTimes = { ...course.field_times };
  for (const field of Object.keys(changes)) fieldTimes[field] = stamp(at, OTHER_DEVICE);
  return { ...course, ...changes, user_id: 'account-1', updated_at: at, field_times: fieldTimes };
}

describe('fetched changes (sync rules 3 and 5)', () => {
  it('adds records from other devices', async () => {
    const course = await createCourse({ name: 'Local', exam_date: null, language: 'material' });
    const other = { ...course, id: crypto.randomUUID(), name: 'From the laptop' };
    await applyPulled([{ table: 'courses', record: other as never }]);
    expect((await getCourse(other.id))?.name).toBe('From the laptop');
  });

  it('takes newer fields from the server and keeps newer fields of this device', async () => {
    const course = await createCourse({ name: 'Networks', exam_date: null, language: 'material' });
    // The laptop renamed it an hour ago; this device has just changed the language.
    await updateCourse(course.id, { name: 'Networks', exam_date: null, language: 'de' });
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const local = (await getCourse(course.id))!;
    const server = fromServer(course, { name: 'Rechnernetze', language: 'en' }, hourAgo);
    // The laptop's rename is older than the creation here, so it should not win either…
    await applyPulled([{ table: 'courses', record: server as never }]);
    expect((await getCourse(course.id))!).toMatchObject({ name: 'Networks', language: 'de' });

    // …but a rename made after the last local change does.
    const later = new Date(Date.now() + 1000).toISOString();
    await applyPulled([{ table: 'courses', record: fromServer(local, { name: 'Rechnernetze' }, later) as never }]);
    expect((await getCourse(course.id))!).toMatchObject({ name: 'Rechnernetze', language: 'de', user_id: 'account-1' });
  });

  it('applying the same records twice changes nothing', async () => {
    const course = await createCourse({ name: 'Networks', exam_date: null, language: 'material' });
    const server = fromServer(course, { name: 'Netze' }, new Date(Date.now() + 1000).toISOString());
    await applyPulled([{ table: 'courses', record: server as never }]);
    const once = await getCourse(course.id);
    await applyPulled([{ table: 'courses', record: server as never }]);
    expect(await getCourse(course.id)).toEqual(once);
  });

  it('keeps fetched activity entries with the device name from the server', async () => {
    await applyPulled([
      {
        table: 'activity',
        record: {
          id: crypto.randomUUID(),
          user_id: 'account-1',
          event: 'backup failed',
          is_problem: true,
          device_id: null,
          device_name: null,
          detail: 'backup location not reachable',
          happened_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          deleted_at: null,
          field_times: {},
        },
      },
    ]);
    const [entry] = await db.activity.toArray();
    expect(entry).toMatchObject({ event: 'backup failed', is_problem: true, device_id: null });
  });
});
