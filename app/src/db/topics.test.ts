import { beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from '@kazuguru/shared';
import { db } from './db.ts';
import { createCourse } from './courses.ts';
import { addTopic, deleteTopic, listTopics, moveTopicUp, renameTopic, restoreTopic } from './topics.ts';

let courseId: string;
const names = async () => (await listTopics(courseId)).map((t) => t.name);

beforeEach(async () => {
  await db.delete();
  await db.open();
  courseId = (await createCourse({ name: 'Ethics', exam_date: null, language: 'material' })).id;
});

describe('C4 topics', () => {
  it('adds topics at the end, in the order the user adds them', async () => {
    await addTopic(courseId, 'Autonomy');
    await addTopic(courseId, ' Fairness  and bias ');
    await addTopic(courseId, 'Privacy');
    expect(await names()).toEqual(['Autonomy', 'Fairness and bias', 'Privacy']);
  });

  it('refuses empty and duplicate names', async () => {
    await addTopic(courseId, 'Privacy');
    await expect(addTopic(courseId, '   ')).rejects.toBeInstanceOf(ValidationError);
    await expect(addTopic(courseId, 'privacy')).rejects.toThrow('This topic already exists.');
    expect(await names()).toEqual(['Privacy']);
  });

  it('allows the same topic name in another course', async () => {
    const other = await createCourse({ name: 'Networks', exam_date: null, language: 'material' });
    await addTopic(courseId, 'Basics');
    await addTopic(other.id, 'Basics');
    expect(await listTopics(other.id)).toHaveLength(1);
  });

  it('renames a topic, also to a different case of its own name', async () => {
    const t = await addTopic(courseId, 'Autonomy');
    await addTopic(courseId, 'Privacy');
    await renameTopic(t.id, 'Respect for autonomy');
    await renameTopic(t.id, 'respect for autonomy');
    expect(await names()).toEqual(['respect for autonomy', 'Privacy']);
    await expect(renameTopic(t.id, 'PRIVACY')).rejects.toBeInstanceOf(ValidationError);
    await expect(renameTopic(t.id, '')).rejects.toBeInstanceOf(ValidationError);
  });

  it('moves a topic up; the first topic stays first', async () => {
    const a = await addTopic(courseId, 'A');
    await addTopic(courseId, 'B');
    const c = await addTopic(courseId, 'C');
    await moveTopicUp(c.id);
    expect(await names()).toEqual(['A', 'C', 'B']);
    await moveTopicUp(c.id);
    expect(await names()).toEqual(['C', 'A', 'B']);
    await moveTopicUp(c.id);
    await moveTopicUp(c.id);
    expect(await names()).toEqual(['C', 'A', 'B']);
    await moveTopicUp(a.id);
    expect(await names()).toEqual(['A', 'C', 'B']);
  });

  it('skips deleted topics when moving up', async () => {
    await addTopic(courseId, 'A');
    const b = await addTopic(courseId, 'B');
    const c = await addTopic(courseId, 'C');
    await deleteTopic(b.id);
    await moveTopicUp(c.id);
    expect(await names()).toEqual(['C', 'A']);
  });

  it('deletes a topic and Undo brings it back at its old place', async () => {
    await addTopic(courseId, 'Topic 1');
    const t2 = await addTopic(courseId, 'Topic 2');
    await addTopic(courseId, 'Topic 3');
    await deleteTopic(t2.id);
    expect(await names()).toEqual(['Topic 1', 'Topic 3']);
    await addTopic(courseId, 'Topic 4');
    await restoreTopic(t2.id);
    expect(await names()).toEqual(['Topic 1', 'Topic 2', 'Topic 3', 'Topic 4']);
  });

  it('allows a new topic with the name of a deleted one', async () => {
    const t = await addTopic(courseId, 'Privacy');
    await deleteTopic(t.id);
    await addTopic(courseId, 'Privacy');
    expect(await names()).toEqual(['Privacy']);
  });

  it('writes an outbox entry for every topic change', async () => {
    const start = await db.outbox.count();
    const a = await addTopic(courseId, 'A');
    const b = await addTopic(courseId, 'B');
    await renameTopic(a.id, 'A2');
    await moveTopicUp(b.id); // two topics change place: two entries
    await deleteTopic(a.id);
    await restoreTopic(a.id);
    const entries = await db.outbox.where('seq').above(start).toArray();
    expect(entries.map((e) => [e.op, Object.keys(e.fields).sort().join(',')])).toEqual([
      ['create', 'course_id,created_at,deleted_at,name,position,updated_at,user_id'],
      ['create', 'course_id,created_at,deleted_at,name,position,updated_at,user_id'],
      ['update', 'name'],
      ['update', 'position'],
      ['update', 'position'],
      ['update', 'deleted_at'],
      ['update', 'deleted_at'],
    ]);
    expect(entries.every((e) => e.table === 'topics')).toBe(true);
  });
});
