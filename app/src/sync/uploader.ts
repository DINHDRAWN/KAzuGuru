import { UPLOAD_CHUNK_BYTES } from '@kazuguru/shared';
import { db } from '../db/db.ts';
import { api } from './api.ts';

/**
 * C2: sends files waiting on this device, piece by piece. It first asks the server how much has
 * arrived, so an upload interrupted by a lost connection or a closed app continues where it
 * stopped. A file leaves this device only once the server has all of it.
 * Errors (server away, login needed) are passed on to the sync engine.
 * Returns whether any bytes went up.
 */
export async function uploadPending(): Promise<boolean> {
  let progress = false;
  // E6: photos of handwritten answers, once their attempt has reached the server.
  for (const photo of await db.photos.filter((p) => !p.sent).toArray()) {
    if (await api.uploadPhoto(photo.id, photo.photo)) {
      await db.photos.update(photo.id, { sent: true });
      progress = true;
    }
  }
  for (const upload of await db.uploads.toArray()) {
    const material = await db.materials.get(upload.id);
    if (!material || material.deleted_at || material.status !== 'uploading') {
      await db.uploads.delete(upload.id);
      continue;
    }
    const state = await api.uploadState(upload.id);
    // The server does not know the file yet: its record is still on the way. Next time.
    if (!state) continue;
    let received = state.received;
    let complete = state.complete;
    await db.uploads.update(upload.id, { sent: received });
    while (!complete && received < upload.file.size) {
      // Stop if the file was deleted meanwhile.
      if (!(await db.uploads.get(upload.id))) break;
      const answer = await api.uploadChunk(upload.id, received, upload.file.slice(received, received + UPLOAD_CHUNK_BYTES));
      if (answer.received > received) progress = true;
      received = answer.received;
      complete = answer.complete;
      await db.uploads.update(upload.id, { sent: received });
    }
    if (complete || received >= upload.file.size) {
      await db.transaction('rw', db.uploads, db.materials, async () => {
        await db.uploads.delete(upload.id);
        const current = await db.materials.get(upload.id);
        // Shown at once; the server's own progress follows with the next fetch.
        if (current?.status === 'uploading') await db.materials.update(upload.id, { status: 'processing', step: 'pages' });
      });
      progress = true;
    }
  }
  return progress;
}
