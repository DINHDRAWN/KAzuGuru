import { execSync } from 'node:child_process';
import { docker } from '../server/test/stack.ts';

/**
 * Builds the app (for the tests that install it from a copy) and starts the Docker test stack:
 * server and database under their own project name, so tests never touch real data.
 */
export default function globalSetup(): void {
  execSync('npm run build', { stdio: 'inherit' });
  try {
    docker(['up', '-d', '--build', '--wait']);
  } catch (error) {
    const e = error as { stderr?: string; message: string };
    throw new Error(`The end-to-end tests need Docker. Start Docker Desktop and try again.\n${e.stderr ?? e.message}`);
  }
  // Creates the backup repository, or confirms that it exists.
  docker(['exec', '-T', 'server', 'npm', 'run', 'backup', '--', 'init']);
}
