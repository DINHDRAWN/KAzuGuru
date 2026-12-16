import { docker } from './stack.ts';

/** Starts the test database, if it is not running yet. */
export default function setup(): void {
  try {
    docker(['up', '-d', '--wait', 'db']);
  } catch (error) {
    const e = error as { stderr?: string; message: string };
    throw new Error(
      `The server tests need Docker with the test database. Start Docker Desktop and try again.\n${e.stderr ?? e.message}`,
    );
  }
}
