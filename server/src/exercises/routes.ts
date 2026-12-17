import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { MAX_PHOTO_BYTES } from '@kazuguru/shared';
import type { Config } from '../config.ts';
import type { Db } from '../db/db.ts';
import { queueJob } from '../materials/process.ts';
import { photoPath } from '../materials/storage.ts';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * E6: the photo of a handwritten answer. The device sends it in one piece once the attempt has
 * reached the server; then the AI grades it.
 */
export function photoRoutes(app: FastifyInstance, config: Config, db: Db, after: { nudge: () => void }) {
  for (const type of PHOTO_TYPES) {
    app.addContentTypeParser(type, { parseAs: 'buffer', bodyLimit: MAX_PHOTO_BYTES }, (_req, body, done) => done(null, body));
  }

  async function owned(id: string, userId: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) return null;
    const r = await db.query<{ id: string; user_id: string; has_photo: boolean; photo_mime: string | null; grading_status: string }>(
      'select id, user_id, has_photo, photo_mime, grading_status from attempts where id = $1 and deleted_at is null',
      [id],
    );
    const row = r.rows[0];
    return row && row.user_id === userId && row.has_photo ? row : null;
  }

  app.put<{ Params: { id: string }; Body: Buffer }>('/api/attempts/:id/photo', async (req, reply) => {
    const userId = req.session!.userId;
    const mime = String(req.headers['content-type'] ?? '').split(';')[0]!.trim();
    if (!PHOTO_TYPES.includes(mime) || !Buffer.isBuffer(req.body) || req.body.length === 0) return reply.code(400).send({ error: 'bad request' });
    const attempt = await owned(req.params.id, userId);
    if (!attempt) return reply.code(404).send({ error: 'not found' });
    if (attempt.photo_mime) return { complete: true };
    const path = photoPath(config.filesDir, userId, attempt.id, mime);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, req.body);
    await db.query('update attempts set photo_mime = $2 where id = $1', [attempt.id, mime]);
    if (attempt.grading_status === 'waiting_for_ai') {
      await queueJob(db, { userId, kind: 'grade', attemptId: attempt.id });
      after.nudge();
    }
    return { complete: true };
  });

  app.get<{ Params: { id: string } }>('/api/attempts/:id/photo', async (req, reply) => {
    const attempt = await owned(req.params.id, req.session!.userId);
    if (!attempt?.photo_mime) return reply.code(404).send({ error: 'not found' });
    reply.header('cache-control', 'private, max-age=31536000, immutable');
    reply.type(attempt.photo_mime);
    return reply.send(createReadStream(photoPath(config.filesDir, attempt.user_id, attempt.id, attempt.photo_mime)));
  });
}
