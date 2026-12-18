import { useEffect, useState } from 'react';
import { apiFetch, apiUrl, IS_APP } from './client.ts';

/**
 * C5: the original image of a page. In the browser, the image comes from the server with the
 * login cookie, and the service worker keeps it for offline use. The store app loads it with its
 * token and keeps it in the same cache itself.
 */

export const PAGE_IMAGE_CACHE = 'page-images';

export function pageImagePath(pageId: string): string {
  return `/api/pages/${pageId}/image`;
}

/** The cache key of a page image: its full address. */
export function pageImageKey(pageId: string): string {
  return new URL(apiUrl(pageImagePath(pageId)), location.origin).href;
}

/** Loads a page image into the cache if it is not there yet. */
export async function cachePageImage(pageId: string): Promise<Response> {
  const key = pageImageKey(pageId);
  const cache = 'caches' in globalThis ? await caches.open(PAGE_IMAGE_CACHE) : null;
  const cached = await cache?.match(key);
  if (cached) return cached;
  const response = await apiFetch(pageImagePath(pageId));
  if (!response.ok) throw new Error(`page image ${response.status}`);
  await cache?.put(key, response.clone());
  return response;
}

/** The src of a page image: the server path in the browser, a local copy in the store app. */
export function usePageImage(pageId: string | null): { src: string | null; failed: boolean } {
  const [state, setState] = useState<{ src: string | null; failed: boolean }>({ src: null, failed: false });
  useEffect(() => {
    if (!pageId) return;
    if (!IS_APP) {
      setState({ src: pageImagePath(pageId), failed: false });
      return;
    }
    let url: string | null = null;
    let gone = false;
    cachePageImage(pageId)
      .then((response) => response.blob())
      .then((blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setState({ src: url, failed: false });
      })
      .catch(() => !gone && setState({ src: null, failed: true }));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [pageId]);
  return state;
}
