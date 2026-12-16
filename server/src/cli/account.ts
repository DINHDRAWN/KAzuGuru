/**
 * G1: creates the single account, or sets a new password for it, on the mini PC.
 *
 *   docker compose exec server npm run account
 *   docker compose exec -T server npm run account -- --login NAME --password-stdin   (for scripts)
 *
 * A new password logs out every device (G2, G3): each one shows the login screen as soon as it
 * reaches the server again, and keeps its waiting changes until then.
 */
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { logActivity } from '../activity/log.ts';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../auth/password.ts';
import { loadConfig } from '../config.ts';
import { createPool, migrate, transaction } from '../db/db.ts';

const { values } = parseArgs({
  options: { login: { type: 'string' }, 'password-stdin': { type: 'boolean', default: false } },
});

async function readStdin(): Promise<string> {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text.replace(/\r?\n$/, '');
}

/** Asks for a password without showing it. */
async function askHidden(question: string): Promise<string> {
  const stdin = process.stdin;
  process.stdout.write(question);
  stdin.setRawMode?.(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = (chars: string) => {
      for (const char of chars) {
        if (char === '\r' || char === '\n') {
          stdin.setRawMode?.(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (char === '\u0003') return reject(new Error('Cancelled.'));
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on('data', onData);
  });
}

const config = loadConfig();
const db = createPool(config.databaseUrl);
try {
  await migrate(db);
  const existing = (await db.query<{ id: string; login: string }>('select id, login from accounts where deleted_at is null limit 1'))
    .rows[0];

  let login = values.login?.trim();
  let password: string;
  if (values['password-stdin']) {
    password = await readStdin();
  } else {
    if (!login) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await rl.question(existing ? `Login name [${existing.login}]: ` : 'Login name: ');
      rl.close();
      login = answer.trim() || existing?.login;
    }
    password = await askHidden('New password: ');
    if ((await askHidden('Repeat the password: ')) !== password) throw new Error('The passwords are not the same.');
  }
  if (!login) throw new Error('Enter a login name.');
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);

  const hash = await hashPassword(password);
  await transaction(db, async (tx) => {
    if (existing) {
      await tx.query('update accounts set login = $2, password_hash = $3, password_set_at = now(), updated_at = now() where id = $1', [
        existing.id,
        login,
        hash,
      ]);
      await tx.query('update devices set session_hash = null where user_id = $1', [existing.id]);
      await logActivity(tx, { event: 'new password set', userId: existing.id });
    } else {
      await tx.query('insert into accounts (id, login, password_hash, password_set_at) values ($1, $2, $3, now())', [
        randomUUID(),
        login,
        hash,
      ]);
    }
  });
  console.log(existing ? 'New password set. Every device asks for it the next time it reaches the server.' : `Account "${login}" created.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await db.end();
}
