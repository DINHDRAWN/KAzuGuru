import { beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from '@kazuguru/shared';
import { db } from './db.ts';
import { createCourse, deleteCourse, getCourse, listCourses, setCourseArchived, updateCourse } from './courses.ts';
import { addTopic, listTopics } from './topics.ts';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const ethics = { name: 'Ethics in computer science', exam_date: null, language: 'material' } as const;

describe('a fresh device', () => {
  it('starts empty (rule 9)', async () => {
    expect(await listCourses()).toEqual([]);
    expect(await db.topics.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('C1 courses', () => {
  it('creates a course with an id made on the device and no exam date', async () => {
    const course = await createCourse({ ...ethics, name: '  Ethics in   computer science ' });
    expect(course.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(course.name).toBe('Ethics in computer science');
    expect(course.exam_date).toBeNull();
    expect(course.archived).toBe(false);
    expect(course.deleted_at).toBeNull();
    expect(course.user_id).toBeNull();
    expect(await listCourses()).toEqual([course]);
  });

  it('C6: gives a new course the book and the first colour that no other course uses, and sends both', async () => {
    const first = await createCourse(ethics);
    expect([first.icon, first.color]).toEqual(['book', 'blue']);
    const second = await createCourse({ ...ethics, name: 'Statistics' });
    expect(second.color).toBe('teal');
    await updateCourse(first.id, { ...ethics, icon: 'scales', color: 'green' });
    expect((await createCourse({ ...ethics, name: 'Networks' })).color).toBe('blue');
    const chosen = await createCourse({ ...ethics, name: 'LLMs', icon: 'chip', color: 'violet' });
    expect([chosen.icon, chosen.color]).toEqual(['chip', 'violet']);
    const sent = await db.outbox.where('record_id').equals(chosen.id).toArray();
    expect(sent[0]!.fields).toMatchObject({ icon: 'chip', color: 'violet' });
  });

  it('C6: an edit without icon and colour keeps them, and a wrong one is refused', async () => {
    const course = await createCourse({ ...ethics, icon: 'code', color: 'pink' });
    await updateCourse(course.id, { ...ethics, name: 'Ethics' });
    expect((await getCourse(course.id))).toMatchObject({ icon: 'code', color: 'pink' });
    await expect(updateCourse(course.id, { ...ethics, color: 'red' as never })).rejects.toThrow(ValidationError);
  });

  it('creates a course with an exam date and language', async () => {
    const course = await createCourse({ name: 'Introduction to LLMs', exam_date: '2027-02-02', language: 'en' });
    expect((await getCourse(course.id))?.exam_date).toBe('2027-02-02');
    expect((await getCourse(course.id))?.language).toBe('en');
  });

  it('refuses an empty name or an invalid date', async () => {
    await expect(createCourse({ ...ethics, name: '  ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(createCourse({ ...ethics, exam_date: '2027-13-01' })).rejects.toBeInstanceOf(ValidationError);
    expect(await listCourses()).toEqual([]);
    expect(await db.outbox.count()).toBe(0);
  });

  it('renames a course and changes its exam date', async () => {
    const course = await createCourse(ethics);
    await updateCourse(course.id, { ...ethics, name: 'Ethics', exam_date: '2027-03-01' });
    const saved = await getCourse(course.id);
    expect(saved?.name).toBe('Ethics');
    expect(saved?.exam_date).toBe('2027-03-01');
    expect(saved!.updated_at >= course.updated_at).toBe(true);
  });

  it('archives and brings back a course', async () => {
    const course = await createCourse(ethics);
    await setCourseArchived(course.id, true);
    expect((await getCourse(course.id))?.archived).toBe(true);
    await setCourseArchived(course.id, false);
    expect((await getCourse(course.id))?.archived).toBe(false);
  });

  it('deletes a course together with its topics, keeping them as deleted records for sync', async () => {
    const course = await createCourse(ethics);
    const other = await createCourse({ ...ethics, name: 'Networks' });
    await addTopic(course.id, 'Fairness');
    await addTopic(other.id, 'Routing');
    await deleteCourse(course.id);

    expect(await getCourse(course.id)).toBeUndefined();
    expect((await listCourses()).map((c) => c.name)).toEqual(['Networks']);
    expect(await listTopics(course.id)).toEqual([]);
    expect((await listTopics(other.id)).map((t) => t.name)).toEqual(['Routing']);
    const stored = await db.courses.get(course.id);
    expect(stored?.deleted_at).not.toBeNull();
  });

  it('lists courses in the order they were created', async () => {
    await createCourse({ ...ethics, name: 'First' });
    await createCourse({ ...ethics, name: 'Second' });
    await createCourse({ ...ethics, name: 'Third' });
    expect((await listCourses()).map((c) => c.name)).toEqual(['First', 'Second', 'Third']);
  });
});

describe('outbox (sync rule 2)', () => {
  it('writes one outbox entry with every change, naming only the changed fields', async () => {
    const course = await createCourse(ethics);
    let entries = await db.outbox.toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ table: 'courses', record_id: course.id, op: 'create' });
    expect(entries[0]!.fields).toMatchObject({ name: ethics.name, archived: false });

    await updateCourse(course.id, { ...ethics, name: 'Ethics' });
    entries = await db.outbox.toArray();
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({ op: 'update', fields: { name: 'Ethics' } });

    // Saving without a change adds nothing.
    await updateCourse(course.id, { ...ethics, name: 'Ethics' });
    expect(await db.outbox.count()).toBe(2);

    expect(new Set(entries.map((e) => e.change_id)).size).toBe(entries.length);
  });

  it('records a deletion for the course and each of its topics', async () => {
    const course = await createCourse(ethics);
    await addTopic(course.id, 'A');
    await addTopic(course.id, 'B');
    const before = await db.outbox.count();
    await deleteCourse(course.id);
    const after = await db.outbox.where('seq').above(before).toArray();
    const deletions = after.filter((e) => e.table !== 'activity');
    expect(deletions).toHaveLength(3);
    expect(deletions.every((e) => e.op === 'update' && typeof e.fields.deleted_at === 'string')).toBe(true);
  });

  it('logs the deleted course by name, to be sent with the next sync (L2, L3)', async () => {
    const course = await createCourse({ ...ethics, name: 'Networks' });
    await deleteCourse(course.id);
    const [entry] = await db.activity.toArray();
    expect(entry).toMatchObject({ event: 'course deleted', detail: 'Networks', is_problem: false });
    const sent = await db.outbox.where('table').equals('activity').toArray();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.fields).toMatchObject({ event: 'course deleted', detail: 'Networks' });
  });

  it('keeps a change time for every field it changes (sync rule 5)', async () => {
    const course = await createCourse(ethics);
    expect(Object.keys(course.field_times).sort()).toEqual(['archived', 'color', 'created_at', 'deleted_at', 'exam_date', 'icon', 'language', 'name']);
    const created = course.field_times.name!;
    await updateCourse(course.id, { ...ethics, name: 'Ethics' });
    const saved = (await getCourse(course.id))!;
    expect(saved.field_times.name! > created).toBe(true);
    expect(saved.field_times.language).toBe(created);
    expect(saved.field_times.name).toMatch(/^\d{4}-\d\d-\d\dT.*Z#[0-9a-f-]{36}$/);
  });
});
