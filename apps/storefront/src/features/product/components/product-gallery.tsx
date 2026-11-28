'use client';

import type { StoreProductImage } from '@mm/contracts';
import { Dialog, DialogContent, DialogTitle, IconButton, cn } from '@mm/ui';
import { ChevronLeft, ChevronRight, ImageOff, Maximize2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ProductImage } from '@/features/catalog/components/product-card';
import { useProductSelection } from './product-provider';

const MAIN_SIZES = '(min-width: 1024px) 55vw, 100vw';

/**
 * Product photos (docs/PLAN.md §5.4): swipe on phones with dots and "2 / 5", thumbnails beside the
 * photo from laptop width, and a full-screen view (pinch to zoom) on tap. Choosing a colour that
 * has its own photo shows that photo.
 */
export function ProductGallery() {
  const { product, variant } = useProductSelection();
  const images = product.images;
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  const show = useCallback((next: number, smooth = true) => {
    const track = trackRef.current;
    if (!track) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({
      left: next * track.clientWidth,
      behavior: smooth && !reduce ? 'smooth' : 'auto',
    });
  }, []);

  // Keep the counter in step with swipes.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const onScroll = () => setIndex(Math.round(track.scrollLeft / Math.max(track.clientWidth, 1)));
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => track.removeEventListener('scroll', onScroll);
  }, []);

  // A chosen variant with its own photo brings that photo forward.
  useEffect(() => {
    if (!variant) return;
    const own = images.findIndex((image) => image.variantId === variant.id);
    if (own >= 0) show(own);
  }, [variant, images, show]);

  if (images.length === 0) {
    return (
      <div className="grid aspect-square place-items-center rounded-xl bg-surface-muted text-ink-subtle">
        <ImageOff aria-hidden className="size-12" strokeWidth={1.5} />
        <span className="sr-only">No photo yet</span>
      </div>
    );
  }

  return (
    // The thumbnail column only exists with two or more photos; one photo takes the full width.
    <div className={cn(images.length > 1 && 'lg:grid lg:grid-cols-[72px_minmax(0,1fr)] lg:gap-4')}>
      {images.length > 1 ? (
        <ul className="hidden flex-col gap-3 lg:flex" aria-label="Choose a photo">
          {images.map((image, position) => (
            <li key={image.url}>
              <button
                type="button"
                onClick={() => show(position)}
                aria-label={`Show photo ${position + 1} of ${images.length}`}
                aria-current={position === index ? 'true' : undefined}
                className={cn(
                  'block size-[72px] overflow-hidden rounded-md border-2 bg-canvas',
                  position === index ? 'border-ink' : 'border-transparent hover:border-line-strong',
                )}
              >
                <ProductImage image={image} sizes="72px" className="size-full" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="relative">
        <div
          ref={trackRef}
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto rounded-xl bg-canvas"
          role="region"
          aria-label={`${product.title} photos`}
        >
          {images.map((image, position) => (
            <button
              key={image.url}
              type="button"
              onClick={() => setZoomed(true)}
              // Mouse and trackpad: the photo magnifies under the pointer (CSS: .zoom-pan).
              onPointerMove={(event) => {
                if (event.pointerType !== 'mouse') return;
                const box = event.currentTarget.getBoundingClientRect();
                const x = ((event.clientX - box.left) / box.width) * 100;
                const y = ((event.clientY - box.top) / box.height) * 100;
                event.currentTarget.style.setProperty('--zx', `${x}%`);
                event.currentTarget.style.setProperty('--zy', `${y}%`);
              }}
              aria-label={`Photo ${position + 1} of ${images.length}: ${image.alt}. Open full screen`}
              className="zoom-pan relative aspect-square w-full shrink-0 snap-center cursor-zoom-in overflow-hidden"
            >
              <ProductImage
                image={image}
                sizes={MAIN_SIZES}
                priority={position === 0}
                className="size-full"
              />
            </button>
          ))}
        </div>
        <span
          aria-hidden
          className="pointer-events-none absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-surface/90 text-ink shadow-e1"
        >
          <Maximize2 className="size-4" />
        </span>
        {images.length > 1 ? (
          <div className="mt-3 flex items-center justify-center gap-3 lg:hidden">
            <div className="flex gap-1.5" aria-hidden>
              {images.map((image, position) => (
                <span
                  key={image.url}
                  className={cn(
                    'size-2 rounded-full transition-colors',
                    position === index ? 'bg-ink' : 'bg-line-strong',
                  )}
                />
              ))}
            </div>
            <span className="text-meta text-ink-muted tabular-nums" aria-live="polite">
              {index + 1} / {images.length}
            </span>
          </div>
        ) : null}
      </div>

      <Lightbox
        images={images}
        open={zoomed}
        onOpenChange={setZoomed}
        index={index}
        onIndexChange={(next) => {
          setIndex(next);
          show(next, false);
        }}
        title={product.title}
      />
    </div>
  );
}

function Lightbox({
  images,
  open,
  onOpenChange,
  index,
  onIndexChange,
  title,
}: {
  images: StoreProductImage[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  index: number;
  onIndexChange: (index: number) => void;
  title: string;
}) {
  const image = images[Math.min(index, images.length - 1)]!;
  const largest = image.srcSet[image.srcSet.length - 1]?.url ?? image.url;
  const step = (by: number) => onIndexChange((index + by + images.length) % images.length);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="h-[92dvh] max-w-[min(1100px,calc(100vw-1rem))] gap-3 bg-canvas p-3 sm:p-5"
        onKeyDown={(event) => {
          if (images.length < 2) return;
          if (event.key === 'ArrowRight') step(1);
          if (event.key === 'ArrowLeft') step(-1);
        }}
      >
        <DialogTitle className="pr-12 text-small font-medium text-ink">
          {title}
          {images.length > 1 ? (
            <span className="ml-2 text-ink-muted tabular-nums">
              {index + 1} / {images.length}
            </span>
          ) : null}
        </DialogTitle>
        <div className="relative min-h-0 flex-1 overflow-auto">
          {/* Full size; phones can pinch to zoom. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={largest}
            alt={image.alt}
            className="mx-auto h-full w-full touch-pinch-zoom object-contain"
          />
        </div>
        {images.length > 1 ? (
          <div className="flex justify-center gap-3">
            <IconButton label="Previous photo" variant="secondary" onClick={() => step(-1)}>
              <ChevronLeft aria-hidden />
            </IconButton>
            <IconButton label="Next photo" variant="secondary" onClick={() => step(1)}>
              <ChevronRight aria-hidden />
            </IconButton>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
