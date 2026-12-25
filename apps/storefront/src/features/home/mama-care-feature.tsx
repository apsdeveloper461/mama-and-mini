import { Button } from '@mm/ui';
import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { ScrollStage } from '@/components/motion/scroll-stage';

/**
 * Mama Care (docs/PLAN.md §5.4 Home 6) as a full-screen photo with a large headline. As it scrolls
 * past, the photo settles from a slight zoom and the words drift up a little more slowly. On phones
 * and tablets the photo sits above the words on a plum band, so the text never covers the faces.
 */
export function MamaCareFeature() {
  return (
    <ScrollStage className="feature-stage" aria-labelledby="mama-care-heading">
      <div className="feature-photo">
        {/* Wide screens: the full-screen window photo, with the words over it. */}
        <Image
          src="/images/home/mama-care-window.webp"
          alt="A mother holding her baby by a sunny window"
          fill
          sizes="100vw"
          className="feature-img object-cover object-[60%_40%] max-lg:hidden"
        />
        {/* Phones and tablets: a photo that keeps both faces in view, with the words below it. */}
        <Image
          src="/images/home/mama-care-mobile.webp"
          alt="A smiling mother holding her baby over her shoulder"
          fill
          sizes="100vw"
          className="object-cover lg:hidden"
        />
        <div className="feature-shade" aria-hidden="true" />
      </div>
      <div className="feature-copy container-wide">
        <p className="label-mono text-canvas/80">Mama Care</p>
        <h2
          id="mama-care-heading"
          className="mt-3 max-w-3xl font-display font-extrabold text-[clamp(2.75rem,8vw,7rem)] leading-[0.95] text-canvas"
        >
          A little time <span className="text-brand-sun">for you.</span>
        </h2>
        <p className="mt-5 max-w-md text-body text-canvas/90">
          Skincare, hair care, wellness and nursing essentials, chosen for mothers who give their
          whole day to everyone else.
        </p>
        <Button asChild size="lg" className="mt-8">
          <Link href="/c/mama-care">
            Shop Mama Care
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
    </ScrollStage>
  );
}
