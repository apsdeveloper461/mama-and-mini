import type { ImageRendition } from '../../database/schema';
import { MEDIA_BUCKET, type ObjectStorage } from './storage';

/** Public URLs of a photo's renditions, smallest first. */
export function renditionUrls(
  storage: ObjectStorage,
  renditions: ImageRendition[],
): Array<{ width: number; url: string }> {
  return [...renditions]
    .sort((a, b) => a.width - b.width)
    .map((r) => ({ width: r.width, url: storage.publicUrl(MEDIA_BUCKET, r.key) }));
}

/** The smallest rendition's storage key (what an order keeps to show its items later). */
export function thumbnailKey(renditions: ImageRendition[]): string | null {
  return [...renditions].sort((a, b) => a.width - b.width)[0]?.key ?? null;
}

/** The smallest rendition: what lists and tables show. */
export function thumbnailUrl(storage: ObjectStorage, renditions: ImageRendition[]): string | null {
  return renditionUrls(storage, renditions)[0]?.url ?? null;
}
