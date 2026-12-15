import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..');
const src = join(root, 'app', 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('DESIGN.md rules', () => {
  it('has no colour value outside tokens.css', () => {
    const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|color-mix)\(/i;
    const offenders = files(src)
      .filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith('tokens.css') && !f.endsWith('.test.ts'))
      .flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .map((line, i) => ({ line, at: `${relative(root, f)}:${i + 1}` }))
          .filter(({ line }) => colour.test(line))
          .map(({ at }) => at),
      );
    expect(offenders).toEqual([]);
  });

  it('defines every colour from DESIGN.md under its name', () => {
    const design = readFileSync(join(root, 'docs', 'DESIGN.md'), 'utf8');
    const tokens = readFileSync(join(src, 'styles', 'tokens.css'), 'utf8').toLowerCase();
    const rows = [...design.matchAll(/^\| `([a-z-]+)` \| `([^`]+)` \|/gm)];
    expect(rows.length).toBeGreaterThanOrEqual(16);
    for (const [, name, value] of rows) {
      expect(tokens, name).toContain(`--${name}: ${value!.toLowerCase()};`);
    }
    expect(tokens).toContain('color-scheme: dark');
  });

  it('serves the app icons from design/icons unchanged', () => {
    for (const name of ['icon.svg', 'icon-32.png', 'icon-180.png', 'icon-192.png', 'icon-512.png']) {
      const original = readFileSync(join(root, 'design', 'icons', name));
      const served = readFileSync(join(root, 'app', 'public', 'icons', name));
      expect(served.equals(original), name).toBe(true);
    }
  });
});
