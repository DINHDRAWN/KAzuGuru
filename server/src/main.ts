import { buildApp } from './app.ts';
import { startSchedule } from './backup/schedule.ts';
import { loadConfig } from './config.ts';
import { createPool, migrate } from './db/db.ts';
import { listenForChanges } from './sync/listen.ts';

const config = loadConfig();
const db = createPool(config.databaseUrl);

// The database container may still be starting after a power cut; wait for it.
for (let attempt = 1; ; attempt++) {
  try {
    await db.query('select 1');
    break;
  } catch (error) {
    if (attempt >= 30) throw error;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

const applied = await migrate(db);
const { app, hub, worker } = await buildApp(config, db);
if (applied.length) app.log.info({ applied }, 'database updated');

const stopSchedule = startSchedule(config, db, hub, app.log);
const stopListening = listenForChanges(config.databaseUrl, hub, app.log);
await worker.start();
await app.listen({ port: config.port, host: config.host });

async function shutdown() {
  stopSchedule();
  await stopListening();
  await app.close();
  await db.end();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
