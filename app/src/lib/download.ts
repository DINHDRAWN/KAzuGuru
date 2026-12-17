import { db, getMeta, setMeta } from '../db/db.ts';

/**
 * Download for offline (SPEC): exercises and page text are on the device through sync already;
 * a download adds the original page images, into the cache the offline service worker reads
 * (vite.config.ts, "page-images"), so source pages open without the server too.
 */

const CACHE = 'page-images';
/** About this much per page image, for the size shown before a download. */
export const BYTES_PER_PAGE = 150_000;

export interface DownloadState {
  at: string;
  pages: number;
  /** The newest file of the course at the time of the download. */
  newestMaterial: string | null;
}

const KEY = (courseId: string) => `download:${courseId}`;

/** Page images of the course's processed files. */
export async function coursePageImages(courseId: string): Promise<string[]> {
  const materials = await db.materials.where('course_id').equals(courseId).filter((m) => m.deleted_at === null && m.status === 'ready').toArray();
  const ids: string[] = [];
  for (const m of materials) {
    const pages = await db.pages.where('material_id').equals(m.id).filter((p) => p.deleted_at === null && p.has_image).toArray();
    ids.push(...pages.map((p) => p.id));
  }
  return ids;
}

export async function newestMaterial(courseId: string): Promise<string | null> {
  const materials = await db.materials.where('course_id').equals(courseId).filter((m) => m.deleted_at === null && m.status === 'ready').toArray();
  return materials.map((m) => m.created_at).sort().at(-1) ?? null;
}

export async function downloadState(courseId: string): Promise<DownloadState | null> {
  return (await getMeta<DownloadState>(KEY(courseId))) ?? null;
}

/** Free space on the device, or null if the browser does not say. */
export async function freeSpace(): Promise<number | null> {
  if (!navigator.storage?.estimate) return null;
  const { usage, quota } = await navigator.storage.estimate();
  return quota !== undefined && usage !== undefined ? quota - usage : null;
}

/** Saves the page images that are not on the device yet. Errors (server away) stop it. */
export async function downloadCourse(courseId: string, onProgress: (done: number, total: number) => void): Promise<void> {
  const ids = await coursePageImages(courseId);
  const cache = 'caches' in globalThis ? await caches.open(CACHE) : null;
  let done = 0;
  onProgress(0, ids.length);
  for (const id of ids) {
    const url = new URL(`/api/pages/${id}/image`, location.origin).href;
    if (cache && !(await cache.match(url))) {
      const response = await fetch(url, { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`page image ${response.status}`);
      await cache.put(url, response);
    }
    onProgress(++done, ids.length);
  }
  await setMeta(KEY(courseId), { at: new Date().toISOString(), pages: ids.length, newestMaterial: await newestMaterial(courseId) } satisfies DownloadState);
}
