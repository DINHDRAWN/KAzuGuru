import type { DeviceKind } from '@kazuguru/shared';

/** How the interface refers to this device: "Storage on this phone". */
export type DeviceWord = 'phone' | 'tablet' | 'device';

/** What to call this device in the interface, from its type (the user is not asked). */
export function deviceKind(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints): DeviceWord {
  if (/iPhone|iPod/.test(userAgent) || (/Android/.test(userAgent) && /Mobile/.test(userAgent))) return 'phone';
  // iPads report themselves as a Mac, but have a touch screen.
  if (/iPad|Android/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return 'tablet';
  return 'device';
}

/**
 * Opens the date picker of a field that lies over its row: a computer's browser opens it only from
 * its own small button otherwise. Phones open it on a tap anyway; a second request is ignored.
 */
export function openPicker(input: HTMLInputElement): void {
  try {
    input.showPicker?.();
  } catch {
    // Not allowed here (or already open): the field still takes typed dates.
  }
}

/** Bytes this app stores on the device, or null if the browser does not say. */
export async function storageUsed(): Promise<number | null> {
  if (!navigator.storage?.estimate) return null;
  const { usage } = await navigator.storage.estimate();
  return usage ?? null;
}

export function formatMegabytes(bytes: number): string {
  const mb = bytes / 1_000_000;
  if (mb < 0.05) return '0 MB';
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/**
 * Asks the browser not to delete this app's data when storage runs low.
 * Called after the user's first change, so browsers that ask the user do so at a sensible moment.
 */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (!navigator.storage?.persist || (await navigator.storage.persisted())) return;
    await navigator.storage.persist();
  } catch {
    // Not supported or refused: the app still works, the data is just less protected.
  }
}

/** The kind of this device, which names it in the activity log (L4), for example "iphone". */
export function deviceType(
  userAgent = navigator.userAgent,
  touchPoints = navigator.maxTouchPoints,
): DeviceKind {
  if (/iPhone|iPod/.test(userAgent)) return 'iphone';
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return 'ipad';
  if (/Android/.test(userAgent)) return 'android';
  return 'laptop';
}
