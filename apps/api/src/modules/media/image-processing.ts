import { createHash } from 'node:crypto';
import sharp from 'sharp';

/** Widths the storefront picks from (docs/PLAN.md §7.1); never upscaled. */
export const RENDITION_WIDTHS = [320, 640, 960, 1440] as const;
export const MIN_IMAGE_SIDE = 400;
/** Guards against decompression bombs: a 10 MB file can claim billions of pixels. */
const MAX_INPUT_PIXELS = 50_000_000;
const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export class ImageRejectedError extends Error {}

export interface ProcessedImage {
  /** Upright dimensions of the original. */
  width: number;
  height: number;
  /** Short content hash, used in object names so renditions can be cached forever. */
  hash: string;
  renditions: Array<{ width: number; data: Buffer }>;
}

/**
 * Checks what the file really is (by decoding it, not trusting its name or MIME type), turns it
 * upright, and re-encodes it as WebP at a few widths. Re-encoding drops all metadata — EXIF, GPS,
 * camera details — which matters for photos of children (docs/PLAN.md §10.6).
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  let meta: sharp.Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw new ImageRejectedError("This file isn't a photo we can read. Use a JPEG, PNG or WebP.");
  }
  if (!meta.format || !ACCEPTED_FORMATS.has(meta.format) || !meta.width || !meta.height) {
    throw new ImageRejectedError("This file isn't a photo we can read. Use a JPEG, PNG or WebP.");
  }
  if ((meta.pages ?? 1) > 1) {
    throw new ImageRejectedError('Animated images are not supported. Use a still photo.');
  }
  // EXIF orientations 5–8 are rotated by 90°: the upright image swaps width and height.
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;
  if (Math.min(width, height) < MIN_IMAGE_SIDE) {
    throw new ImageRejectedError(
      `This photo is too small (${width}×${height}). Use one at least ${MIN_IMAGE_SIDE}px on each side.`,
    );
  }

  const widths: number[] = RENDITION_WIDTHS.filter((w) => w <= width);
  // Keep the full detail of originals that fall between two standard widths.
  if (width < RENDITION_WIDTHS[RENDITION_WIDTHS.length - 1]! && !widths.includes(width)) {
    widths.push(width);
  }

  const renditions = [];
  for (const target of widths) {
    let data: Buffer;
    try {
      data = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
        .rotate()
        .resize({ width: target, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    } catch {
      throw new ImageRejectedError('This photo looks damaged. Try exporting it again.');
    }
    renditions.push({ width: target, data });
  }

  return {
    width,
    height,
    hash: createHash('sha256').update(input).digest('hex').slice(0, 16),
    renditions,
  };
}
