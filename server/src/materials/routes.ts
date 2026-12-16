import { createReadStream } from 'node:fs';
import { mkdir, open, rename, stat } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { UPLOAD_CHUNK_BYTES } from '@kazuguru/shared';
import type { Config } from '../config.ts';
import { transaction, type Db } from '../db/db.ts';
import { serverUpdate } from '../sync/server-write.ts';
import { renderPdfPage } from './extract.ts';
import { queueJob } from './process.ts';
import { materialFolder, originalPath, partialPath } from './storage.ts';

interface UploadRow {
  id: string;
  user_id: string;
  size: number;
  mime: string;
  status: string;
  received: number;
  deleted_at: string | null;
}

/**
 * C2: uploads in pieces. The device asks how much has arrived, then sends the rest piece by
 * piece, each with its offset. A piece that does not fit the offset is refused with the number
 * of bytes the server has, so an interrupted upload continues where it stopped.
 */
export function materialRoutes(app: FastifyInstance, config: Config, db: Db, after: { nudge: () => void; notify: (userId: string) => void }) {
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: UPLOAD_CHUNK_BYTES * 2 }, (_req, body, done) =>
    done(null, body),
  );

  async function owned(id: string, userId: string): Promise<UploadRow | null> {
    if (!/^[0-9a-f-]{36}$/.test(id)) return null;
    const r = await db.query<UploadRow>(
      'select id, user_id, size::float8 as size, mime, status, received::float8 as received, deleted_at from materials where id = $1',
      [id],
    );
    const row = r.rows[0];
    return row && row.user_id === userId && !row.deleted_at ? row : null;
  }

  app.get<{ Params: { id: string } }>('/api/uploads/:id', async (req, reply) => {
    const row = await owned(req.params.id, req.session!.userId);
    if (!row) return reply.code(404).send({ error: 'not found' });
    return { received: row.status === 'uploading' ? row.received : row.size, size: row.size, complete: row.status !== 'uploading' };
  });

  app.put<{ Params: { id: string }; Body: Buffer }>('/api/uploads/:id', async (req, reply) => {
    const userId = req.session!.userId;
    const offset = Number(req.headers['upload-offset']);
    const chunk = req.body;
    if (!Buffer.isBuffer(chunk) || !Number.isSafeInteger(offset) || offset < 0) return reply.code(400).send({ error: 'bad request' });

    const result = await transaction(db, async (tx) => {
      const r = await tx.query<UploadRow>(
        'select id, user_id, size::float8 as size, mime, status, received::float8 as received, deleted_at from materials where id = $1 for update',
        [req.params.id],
      );
      const row = r.rows[0];
      if (!row || row.user_id !== userId || row.deleted_at) return { code: 404 as const };
      if (row.status !== 'uploading') return { code: 200 as const, received: row.size, complete: true };
      if (offset !== row.received) return { code: 409 as const, received: row.received };
      if (offset + chunk.length > row.size) return { code: 400 as const };

      const folder = materialFolder(config.filesDir, userId, row.id);
      await mkdir(folder, { recursive: true });
      const part = partialPath(config.filesDir, userId, row.id);
      // Writes the piece at its offset; anything after it from an earlier, broken try is cut off.
      const handle = await open(part, offset === 0 ? 'w' : 'r+');
      try {
        await handle.truncate(offset);
        await handle.write(chunk, 0, chunk.length, offset);
      } finally {
        await handle.close();
      }
      const received = offset + chunk.length;
      await tx.query('update materials set received = $2 where id = $1', [row.id, received]);
      if (received < row.size) return { code: 200 as const, received, complete: false };

      // Complete: the file is kept, and processing starts.
      if ((await stat(part)).size !== row.size) return { code: 409 as const, received: 0 };
      await rename(part, originalPath(config.filesDir, userId, row.id, row.mime));
      await serverUpdate(tx, 'materials', { id: row.id }, { status: 'processing', step: 'pages', progress_done: 0, progress_total: 0 });
      await queueJob(tx, { userId, kind: 'process_material', materialId: row.id });
      return { code: 200 as const, received, complete: true };
    });

    if (result.code === 404) return reply.code(404).send({ error: 'not found' });
    if (result.code === 400) return reply.code(400).send({ error: 'bad request' });
    if (result.code === 409) return reply.code(409).send({ received: result.received });
    if (result.complete) {
      after.notify(userId);
      after.nudge();
    }
    return { received: result.received, complete: result.complete };
  });

  /** C5: the original page as an image, rendered from the PDF the first time it is asked for. */
  app.get<{ Params: { id: string } }>('/api/pages/:id/image', async (req, reply) => {
    if (!/^[0-9a-f-]{36}$/.test(req.params.id)) return reply.code(404).send({ error: 'not found' });
    const r = await db.query<{ page_number: number; material_id: string; user_id: string; mime: string; deleted_at: string | null }>(
      `select p.page_number, p.material_id, p.user_id, m.mime, p.deleted_at from pages p join materials m on m.id = p.material_id
        where p.id = $1`,
      [req.params.id],
    );
    const page = r.rows[0];
    if (!page || page.user_id !== req.session!.userId || page.deleted_at || !(page.mime === 'application/pdf' || page.mime.startsWith('image/'))) {
      return reply.code(404).send({ error: 'not found' });
    }
    const original = originalPath(config.filesDir, page.user_id, page.material_id, page.mime);
    const path =
      page.mime === 'application/pdf'
        ? await renderPdfPage(original, page.page_number, materialFolder(config.filesDir, page.user_id, page.material_id))
        : original;
    // Page images never change; the app keeps them for offline use.
    reply.header('cache-control', 'private, max-age=31536000, immutable');
    reply.type(page.mime === 'application/pdf' ? 'image/png' : page.mime);
    return reply.send(createReadStream(path));
  });
}
