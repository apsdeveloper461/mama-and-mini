import { Button } from '@mm/ui';
import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

/** A photo-led Mama Care feature with a still composition and one clear next step. */
export function MamaCareFeature() {
  return (
    <section className="feature-stage" aria-labelledby="mama-care-heading">
      <div className="feature-photo">
        <Image
          src="/images/home/mama-care-window.webp"
          alt="A mother holding her baby by a sunny window"
          fill
          sizes="100vw"
          className="object-cover object-[60%_40%]"
        />
        <div className="feature-shade" aria-hidden="true" />
      </div>
      <div className="feature-copy container-wide">
        <p className="label-mono text-canvas/80">Mama Care</p>
        <h2
          id="mama-care-heading"
          className="mt-3 max-w-3xl font-display text-[clamp(2.75rem,8vw,7rem)] leading-[0.95] text-canvas"
        >
          A little time <span className="italic">for you.</span>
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
    </section>
  );
}
