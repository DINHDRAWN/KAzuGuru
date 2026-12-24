import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_COLORS, applyAppearance, BACKGROUNDS, DEFAULT_APPEARANCE, loadAppearance, TEXT_SIZES } from './appearance.ts';

const script = readFileSync(join(import.meta.dirname, '..', '..', 'public', 'appearance.js'), 'utf8');

/** A root element that only keeps its attributes. */
function fakeRoot() {
  const attributes = new Map<string, string>();
  return {
    attributes,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
    ownerDocument: { querySelector: () => null },
  };
}

/** What public/appearance.js sets before the first screen is drawn. */
function beforeFirstPaint(saved: string | null): Record<string, string> {
  const root = fakeRoot();
  new Function('document', 'localStorage', script)({ documentElement: root }, { getItem: () => saved });
  return Object.fromEntries(root.attributes);
}

/** What the app sets while it runs. */
function whileRunning(saved: string | null): Record<string, string> {
  const root = fakeRoot();
  applyAppearance(loadAppearance({ getItem: () => saved }), root as unknown as HTMLElement);
  return Object.fromEntries(root.attributes);
}

describe('V2: the look of this device', () => {
  it('sets the same attributes before the first screen as the app does later, for every choice', () => {
    for (const color of APP_COLORS) {
      for (const background of BACKGROUNDS) {
        for (const text of TEXT_SIZES) {
          const saved = JSON.stringify({ color, background, text });
          const expected: Record<string, string> = {};
          if (color !== 'blue') expected['data-color'] = color;
          if (background !== 'black') expected['data-background'] = background;
          if (text !== 'normal') expected['data-text'] = text;
          expect(beforeFirstPaint(saved), saved).toEqual(expected);
          expect(whileRunning(saved), saved).toEqual(expected);
        }
      }
    }
  });

  it('falls back to blue, black and normal for nothing saved, a damaged value or a colour it does not know', () => {
    for (const saved of [null, '{', 'null', JSON.stringify({ color: 'red', background: 'white', text: 'huge' })]) {
      expect(beforeFirstPaint(saved), String(saved)).toEqual({});
      expect(whileRunning(saved), String(saved)).toEqual({});
    }
    expect(loadAppearance({ getItem: () => JSON.stringify({ color: 'violet' }) })).toEqual({ ...DEFAULT_APPEARANCE, color: 'violet' });
  });

  it('never offers red as an app colour (V3)', () => {
    expect(APP_COLORS).not.toContain('red');
  });
});
