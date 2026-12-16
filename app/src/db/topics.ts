import { checkName, newId, normalizeName, ValidationError, type Topic } from '@kazuguru/shared';
import { changeTime, db, recordChange, stamps, STAMPED_FIELDS } from './db.ts';

/** Topics of a course that are not deleted, in the user's order. */
export async function listTopics(courseId: string): Promise<Topic[]> {
  const all = await db.topics.where('[course_id+position]').between([courseId, -Infinity], [courseId, Infinity]).toArray();
  return all.filter((t) => t.deleted_at === null);
}

async function checkTopicName(courseId: string, raw: string, exceptId?: string): Promise<string> {
  const error = checkName(raw, 'topic');
  if (error) throw new ValidationError(error);
  const name = normalizeName(raw);
  const existing = await listTopics(courseId);
  if (existing.some((t) => t.id !== exceptId && t.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new ValidationError('This topic already exists.');
  }
  return name;
}

/** C4: add a topic at the end of the list. Topics are only ever created by the user (rule 3). */
export async function addTopic(courseId: string, rawName: string): Promise<Topic> {
  return db.transaction('rw', db.courses, db.topics, db.outbox, async () => {
    const course = await db.courses.get(courseId);
    if (!course || course.deleted_at !== null) throw new Error('Course not found.');
    const name = await checkTopicName(courseId, rawName);
    // Positions are never reused, including those of deleted topics, so Undo restores the old place.
    const last = await db.topics.where('[course_id+position]').between([courseId, -Infinity], [courseId, Infinity]).last();
    const { now, stamp } = changeTime();
    const topic: Topic = {
      id: newId(),
      user_id: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      field_times: stamps(STAMPED_FIELDS.topics, stamp),
      course_id: courseId,
      name,
      position: last ? last.position + 1 : 0,
    };
    await db.topics.add(topic);
    await recordChange('topics', topic.id, 'create', { created_at: now, course_id: courseId, name, position: topic.position }, now);
    return topic;
  });
}

async function changeTopic(
  id: string,
  changes: Partial<Pick<Topic, 'name' | 'position' | 'deleted_at'>>,
  time = changeTime(),
) {
  const topic = await db.topics.get(id);
  if (!topic) throw new Error('Topic not found.');
  const changed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (topic[key as keyof Topic] !== value) changed[key] = value;
  }
  if (Object.keys(changed).length === 0) return;
  await db.topics.update(id, {
    ...changed,
    updated_at: time.now,
    field_times: { ...topic.field_times, ...stamps(Object.keys(changed), time.stamp) },
  });
  await recordChange('topics', id, 'update', changed, time.now);
}

/** C4: rename a topic. */
export async function renameTopic(id: string, rawName: string): Promise<void> {
  await db.transaction('rw', db.topics, db.outbox, async () => {
    const topic = await db.topics.get(id);
    if (!topic || topic.deleted_at !== null) throw new Error('Topic not found.');
    const name = await checkTopicName(topic.course_id, rawName, id);
    await changeTopic(id, { name });
  });
}

/** C4: move a topic one place up by swapping places with the topic above it. */
export async function moveTopicUp(id: string): Promise<void> {
  await db.transaction('rw', db.topics, db.outbox, async () => {
    const topic = await db.topics.get(id);
    if (!topic || topic.deleted_at !== null) return;
    const topics = await listTopics(topic.course_id);
    const index = topics.findIndex((t) => t.id === id);
    const above = topics[index - 1];
    if (!above) return;
    const time = changeTime();
    await changeTopic(topic.id, { position: above.position }, time);
    await changeTopic(above.id, { position: topic.position }, time);
  });
}

/** C4: delete a topic. It is saved at once; `restoreTopic` undoes it. */
export async function deleteTopic(id: string): Promise<void> {
  await db.transaction('rw', db.topics, db.outbox, async () => {
    await changeTopic(id, { deleted_at: changeTime().now });
  });
}

/** C4: Undo after deleting. The topic comes back at its old place. */
export async function restoreTopic(id: string): Promise<void> {
  await db.transaction('rw', db.topics, db.outbox, async () => {
    await changeTopic(id, { deleted_at: null });
  });
}
