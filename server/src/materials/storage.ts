import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { UPLOAD_TYPES } from '@kazuguru/shared';

/**
 * Where files live on the mini PC (SPEC, Architecture: a folder that is backed up):
 * FILES_DIR/<account>/<file id>/original.<ext>, with page images next to it.
 */
export function materialFolder(filesDir: string, userId: string, materialId: string): string {
  return join(filesDir, userId, materialId);
}

export function originalPath(filesDir: string, userId: string, materialId: string, mime: string): string {
  const ext = UPLOAD_TYPES[mime]?.[0] ?? '.bin';
  return join(materialFolder(filesDir, userId, materialId), `original${ext}`);
}

/** Pieces received so far are written here until the upload is complete. */
export function partialPath(filesDir: string, userId: string, materialId: string): string {
  return join(materialFolder(filesDir, userId, materialId), 'upload.part');
}

export async function removeMaterialFiles(filesDir: string, userId: string, materialId: string): Promise<void> {
  await rm(materialFolder(filesDir, userId, materialId), { recursive: true, force: true });
}

export async function removeAccountFiles(filesDir: string, userId: string): Promise<void> {
  await rm(join(filesDir, userId), { recursive: true, force: true });
}

/** E6: the photo of a handwritten answer, FILES_DIR/<account>/photos/<attempt id>.<ext>. */
export function photoPath(filesDir: string, userId: string, attemptId: string, mime: string): string {
  return join(filesDir, userId, 'photos', `${attemptId}${UPLOAD_TYPES[mime]?.[0] ?? '.bin'}`);
}
