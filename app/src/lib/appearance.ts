/**
 * V1–V3: app colour, background and text size. They are kept on this device only (V2), so phone
 * and laptop can differ; public/appearance.js sets them on the root element before the first
 * screen is drawn, and this module changes them while the app runs.
 */

export const APP_COLORS = ['blue', 'teal', 'violet', 'grey'] as const;
export type AppColor = (typeof APP_COLORS)[number];
export const BACKGROUNDS = ['black', 'dark-blue'] as const;
export type Background = (typeof BACKGROUNDS)[number];
export const TEXT_SIZES = ['normal', 'large'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export interface Appearance {
  color: AppColor;
  background: Background;
  text: TextSize;
}

/** Blue, black and normal: the values in tokens.css without any attribute. */
export const DEFAULT_APPEARANCE: Appearance = { color: 'blue', background: 'black', text: 'normal' };

/** The key in localStorage; public/appearance.js reads the same one. */
export const APPEARANCE_KEY = 'kazuguru-appearance';

const ATTRIBUTES = { color: 'data-color', background: 'data-background', text: 'data-text' } as const;

/** What this device has chosen; anything unknown falls back to the default. */
export function loadAppearance(storage: Pick<Storage, 'getItem'> = localStorage): Appearance {
  let saved: Partial<Record<keyof Appearance, unknown>> = {};
  try {
    saved = JSON.parse(storage.getItem(APPEARANCE_KEY) ?? '{}') ?? {};
  } catch {
    // A damaged value: the default it is.
  }
  const pick = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback;
  return {
    color: pick(APP_COLORS, saved.color, DEFAULT_APPEARANCE.color),
    background: pick(BACKGROUNDS, saved.background, DEFAULT_APPEARANCE.background),
    text: pick(TEXT_SIZES, saved.text, DEFAULT_APPEARANCE.text),
  };
}

/** Sets the choices as attributes on the root element; a default leaves its attribute out. */
export function applyAppearance(appearance: Appearance, root: HTMLElement = document.documentElement): void {
  for (const key of Object.keys(ATTRIBUTES) as (keyof Appearance)[]) {
    if (appearance[key] === DEFAULT_APPEARANCE[key]) root.removeAttribute(ATTRIBUTES[key]);
    else root.setAttribute(ATTRIBUTES[key], appearance[key]);
  }
  // The browser's own bars take the page colour too.
  const meta = root.ownerDocument.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const background = getComputedStyle(root).getPropertyValue('--background').trim();
  if (background) meta.setAttribute('content', background);
}

/** V1, V2: keeps a choice on this device and shows it at once. */
export function saveAppearance(appearance: Appearance, storage: Pick<Storage, 'setItem'> = localStorage): void {
  storage.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
  applyAppearance(appearance);
}
