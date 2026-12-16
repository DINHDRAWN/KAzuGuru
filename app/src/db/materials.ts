import {
  MAX_UPLOAD_BYTES,
  newId,
  uploadType,
  ValidationError,
  type AiBudget,
  type Material,
  type MaterialKind,
  type Page,
} from '@kazuguru/shared';
import { logDeviceEvent } from './activity.ts';
import { changeTime, db, recordChange, stamps, STAMPED_FIELDS } from './db.ts';

/** Why a file cannot be added, in words for the user; null if it can. */
export function fileProblem(file: { name: string; size: number }): string | null {
  if (!uploadType(file.name)) return 'Only PDF, images (PNG, JPEG, WebP) and text files can be added.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) return 'The file is larger than 200 MB.';
  return null;
}

/**
 * C2: adds files to a course. Each file is kept on this device until the server has all of it,
 * so an interrupted upload continues where it stopped. `topicIds` empty means the whole course.
 */
export async function addMaterials(
  courseId: string,
  files: File[],
  kind: MaterialKind,
  topicIds: string[],
): Promise<Material[]> {
  if (files.length === 0) throw new ValidationError('Choose at least one file.');
  for (const file of files) {
    const problem = fileProblem(file);
    if (problem) throw new ValidationError(`${file.name}: ${problem}`);
  }
  const added: Material[] = [];
  await db.transaction('rw', db.materials, db.uploads, db.outbox, async () => {
    for (const file of files) {
      const { now, stamp } = changeTime();
      const material: Material = {
        id: newId(),
        user_id: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        // Only the fields this device sets carry its time; the server's fields take the server's.
        field_times: stamps(STAMPED_FIELDS.materials, stamp),
        course_id: courseId,
        name: file.name,
        kind,
        topic_ids: topicIds,
        size: file.size,
        mime: uploadType(file.name)!,
        status: 'uploading',
        step: 'upload',
        progress_done: 0,
        progress_total: 0,
        page_count: 0,
        error: null,
        estimate_eur: null,
        approved_at: null,
        retry_at: null,
      };
      await db.materials.add(material);
      await db.uploads.add({ id: material.id, file, sent: 0 });
      const { name, size, mime, created_at } = material;
      await recordChange('materials', material.id, 'create', { created_at, course_id: courseId, name, kind, topic_ids: topicIds, size, mime }, now);
      added.push(material);
    }
  });
  return added;
}

async function changeMaterial(id: string, changes: Partial<Pick<Material, 'deleted_at' | 'approved_at' | 'retry_at'>>) {
  await db.transaction('rw', db.materials, db.outbox, async () => {
    const material = await db.materials.get(id);
    if (!material) throw new Error('File not found.');
    const { now, stamp } = changeTime();
    await db.materials.update(id, {
      ...changes,
      updated_at: now,
      field_times: { ...material.field_times, ...stamps(Object.keys(changes), stamp) },
    });
    await recordChange('materials', id, 'update', changes, now);
  });
}

/** Removes a file and its pages, on every device. The name goes to the activity log (L2). */
export async function deleteMaterial(id: string): Promise<void> {
  const material = await db.materials.get(id);
  if (!material || material.deleted_at) return;
  await changeMaterial(id, { deleted_at: changeTime().now });
  await db.uploads.delete(id);
  await db.pages.where('material_id').equals(id).modify({ deleted_at: new Date().toISOString() });
  await logDeviceEvent('file deleted', material.name);
}

/** C3: try a failed file again. */
export async function retryMaterial(id: string): Promise<void> {
  await db.transaction('rw', db.materials, db.outbox, async () => {
    await changeMaterial(id, { retry_at: changeTime().now });
    // Shown at once; the server confirms with its own progress.
    await db.materials.update(id, { status: 'processing', error: null });
  });
}

/** SPEC, Cost: the user starts a large job after seeing its estimated cost. */
export async function approveMaterial(id: string): Promise<void> {
  await db.transaction('rw', db.materials, db.outbox, async () => {
    await changeMaterial(id, { approved_at: changeTime().now });
    await db.materials.update(id, { status: 'processing' });
  });
}

/** Files of a course that are not deleted, in the order they were added. */
export async function listMaterials(courseId: string): Promise<Material[]> {
  const all = await db.materials.where('course_id').equals(courseId).toArray();
  return all
    .filter((m) => m.deleted_at === null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

export async function getMaterial(id: string): Promise<Material | undefined> {
  const material = await db.materials.get(id);
  return material && material.deleted_at === null ? material : undefined;
}

export async function getPage(materialId: string, pageNumber: number): Promise<Page | undefined> {
  const page = await db.pages.where('[material_id+page_number]').equals([materialId, pageNumber]).first();
  return page && page.deleted_at === null ? page : undefined;
}

/** This month's AI spending, as last fetched from the server. */
export async function currentBudget(now = new Date()): Promise<AiBudget | undefined> {
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const rows = await db.ai_budgets.where('month').equals(month).toArray();
  return rows[0];
}

/** Parses a limit typed by the user: "12", "12.5" or "12,50"; null if it is not a valid amount. */
export function parseEuros(text: string): number | null {
  const clean = text.trim().replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(clean)) return null;
  const value = Number(clean);
  return value <= 1000 ? value : null;
}

/** SPEC, Screens: AI spending. The new limit goes to the server, which keeps it. */
export async function setAiLimit(limitEur: number): Promise<void> {
  const budget = await currentBudget();
  if (!budget) throw new Error('No spending record yet.');
  await db.transaction('rw', db.ai_budgets, db.outbox, async () => {
    const { now, stamp } = changeTime();
    await db.ai_budgets.update(budget.id, {
      limit_eur: limitEur,
      updated_at: now,
      field_times: { ...budget.field_times, limit_eur: stamp },
    });
    await recordChange('ai_budgets', budget.id, 'update', { limit_eur: limitEur }, now);
  });
}
