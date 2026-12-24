import {
  checkName,
  isCourseColor,
  isCourseIcon,
  isCourseLanguage,
  isDateOnly,
  newId,
  nextCourseColor,
  normalizeName,
  ValidationError,
  type Course,
  type CourseColor,
  type CourseIcon,
  type CourseLanguage,
} from '@kazuguru/shared';
import { logDeviceEvent } from './activity.ts';
import { deleteMaterial } from './materials.ts';
import { deleteCourseMessages } from './messages.ts';
import { deleteCourseSummaries } from './summaries.ts';
import { changeTime, db, recordChange, stamps, STAMPED_FIELDS } from './db.ts';

export interface CourseInput {
  name: string;
  exam_date: string | null;
  language: CourseLanguage;
  /** C6. Left out, a new course gets the book and the first free colour, and an edit keeps both. */
  icon?: CourseIcon;
  color?: CourseColor;
}

function cleanInput(input: CourseInput): CourseInput {
  const error = checkName(input.name, 'course');
  if (error) throw new ValidationError(error);
  const examDate = input.exam_date === '' ? null : input.exam_date;
  if (examDate !== null && !isDateOnly(examDate)) throw new ValidationError('Enter a valid exam date.');
  if (!isCourseLanguage(input.language)) throw new ValidationError('Choose a language.');
  if (input.icon !== undefined && !isCourseIcon(input.icon)) throw new ValidationError('Choose an icon.');
  if (input.color !== undefined && !isCourseColor(input.color)) throw new ValidationError('Choose a colour.');
  const clean: CourseInput = { name: normalizeName(input.name), exam_date: examDate, language: input.language };
  if (input.icon !== undefined) clean.icon = input.icon;
  if (input.color !== undefined) clean.color = input.color;
  return clean;
}

/** C6: the colour a new course starts with: the first that no other course uses. */
export async function newCourseColor(): Promise<CourseColor> {
  return nextCourseColor((await listCourses()).map((c) => c.color));
}

/** C1, C6: create a course. Returns the new course. */
export async function createCourse(input: CourseInput): Promise<Course> {
  const clean = cleanInput(input);
  const icon = clean.icon ?? 'book';
  const color = clean.color ?? (await newCourseColor());
  const { now, stamp } = changeTime();
  const course: Course = {
    id: newId(),
    user_id: null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    archived: false,
    field_times: stamps(STAMPED_FIELDS.courses, stamp),
    ...clean,
    icon,
    color,
  };
  await db.transaction('rw', db.courses, db.outbox, async () => {
    await db.courses.add(course);
    const { name, language, exam_date, archived, created_at } = course;
    await recordChange('courses', course.id, 'create', { created_at, name, language, exam_date, icon, color, archived }, now);
  });
  return course;
}

type CourseChanges = Partial<Pick<Course, 'name' | 'exam_date' | 'language' | 'icon' | 'color' | 'archived' | 'deleted_at'>>;

/** Saves only the fields that really changed, each with the time of the change (sync rule 5). */
async function changeCourse(id: string, changes: CourseChanges): Promise<Course | undefined> {
  return db.transaction('rw', db.courses, db.outbox, async () => {
    const course = await db.courses.get(id);
    if (!course) throw new Error('Course not found.');
    const changed: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(changes)) {
      if (course[key as keyof Course] !== value) changed[key] = value;
    }
    if (Object.keys(changed).length === 0) return undefined;
    const { now, stamp } = changeTime();
    await db.courses.update(id, {
      ...changed,
      updated_at: now,
      field_times: { ...course.field_times, ...stamps(Object.keys(changed), stamp) },
    });
    await recordChange('courses', id, 'update', changed, now);
    return course;
  });
}

/** C1, C6: rename, set the exam date or language, choose another icon or colour. */
export async function updateCourse(id: string, input: CourseInput): Promise<void> {
  await changeCourse(id, cleanInput(input));
}

/** C1: archive or bring back a course. */
export async function setCourseArchived(id: string, archived: boolean): Promise<void> {
  await changeCourse(id, { archived });
}

/**
 * C1: delete a course and its topics. Records stay as deleted, so the deletion can be synced.
 * The name of the deleted course goes to the activity log (L2, L5).
 */
export async function deleteCourse(id: string): Promise<void> {
  const name = await db.transaction('rw', db.courses, db.topics, db.outbox, async () => {
    const { now, stamp } = changeTime();
    const topics = await db.topics.where('course_id').equals(id).filter((t) => t.deleted_at === null).toArray();
    for (const topic of topics) {
      await db.topics.update(topic.id, {
        deleted_at: now,
        updated_at: now,
        field_times: { ...topic.field_times, deleted_at: stamp },
      });
      await recordChange('topics', topic.id, 'update', { deleted_at: now }, now);
    }
    const before = await changeCourse(id, { deleted_at: now });
    return before?.name ?? null;
  });
  if (name) await logDeviceEvent('course deleted', name);
  // Its files go with it, on every device (and from the mini PC).
  const files = await db.materials.where('course_id').equals(id).filter((m) => m.deleted_at === null).toArray();
  for (const file of files) await deleteMaterial(file.id);
  await deleteCourseMessages(id);
  await deleteCourseSummaries(id);
}

/** All courses that are not deleted, in the order they were created. */
export async function listCourses(): Promise<Course[]> {
  const all = await db.courses.toArray();
  return all
    .filter((c) => c.deleted_at === null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

export async function getCourse(id: string): Promise<Course | undefined> {
  const course = await db.courses.get(id);
  return course && course.deleted_at === null ? course : undefined;
}
