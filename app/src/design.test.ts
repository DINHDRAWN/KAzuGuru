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

/** The rules of one selector in tokens.css, such as `:root[data-color='teal']`. */
function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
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

  it('defines each app colour and the dark blue background from DESIGN.md under its attribute (V1)', () => {
    const design = readFileSync(join(root, 'docs', 'DESIGN.md'), 'utf8');
    const tokens = readFileSync(join(src, 'styles', 'tokens.css'), 'utf8').toLowerCase();

    // | App colour | `primary` | `primary-text` | … |, then one row per app colour other than blue.
    const lines = design.slice(design.indexOf('| App colour |')).split('\n');
    const cells = (line: string) => line.split('|').slice(1, -1).map((cell) => cell.trim().replaceAll('`', ''));
    const names = cells(lines[0]!).slice(1);
    expect(names).toEqual(['primary', 'primary-text', 'selected', 'selected-border', 'selected-text']);
    const rows = lines.slice(2, lines.findIndex((line, i) => i > 1 && !line.startsWith('|'))).map(cells);
    expect(rows.map((row) => row[0])).toEqual(['Teal', 'Violet', 'Grey']);
    for (const [colour, ...values] of rows) {
      const rules = block(tokens, `:root[data-color='${colour!.toLowerCase()}']`);
      names.forEach((name, i) => expect(rules, `${colour} ${name}`).toContain(`--${name}: ${values[i]!.toLowerCase()};`));
    }

    // "The dark blue background replaces `background` with `#0E1424`, `surface` with …"
    const sentence = design.split('\n').find((line) => line.startsWith('The dark blue background replaces'));
    const replaced = [...(sentence ?? '').matchAll(/`([a-z-]+)` with `(#[0-9a-f]{6})`/gi)];
    expect(replaced.map(([, name]) => name)).toEqual(['background', 'surface', 'raised', 'line', 'control-border', 'paper-line']);
    const darkBlue = block(tokens, ":root[data-background='dark-blue']");
    for (const [, name, value] of replaced) expect(darkBlue, name).toContain(`--${name}: ${value!.toLowerCase()};`);
  });

  it('serves the app icons from design/icons unchanged', () => {
    for (const name of ['icon.svg', 'icon-32.png', 'icon-180.png', 'icon-192.png', 'icon-512.png']) {
      const original = readFileSync(join(root, 'design', 'icons', name));
      const served = readFileSync(join(root, 'app', 'public', 'icons', name));
      expect(served.equals(original), name).toBe(true);
    }
  });
});
