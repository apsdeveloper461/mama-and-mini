import { Button } from '@mm/ui';
import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { RiseText } from '@/components/motion/rise-text';
import { ScrollStage } from '@/components/motion/scroll-stage';
import { site } from '@/lib/site';

/**
 * Hero (docs/PLAN.md §5.4 Home 1). On first paint the headline letters rise around a tall capsule
 * photo. Scrolling holds the hero in place while the capsule opens into a full-screen photo, the
 * headline lines drift apart, and a short caption takes over. Under reduced motion it is a still
 * layout, and everything is readable and clickable without JavaScript.
 */
export function Hero() {
  return (
    <ScrollStage className="hero-stage" aria-labelledby="hero-heading">
      <div className="hero-sticky">
        <div className="hero-photo">
          <Image
            src="/images/home/hero-mother-daughter.webp"
            alt="A mother and her daughter laughing together on the sofa"
            fill
            priority
            sizes="100vw"
            className="object-cover object-[72%_30%] lg:object-[70%_30%]"
          />
          <div className="hero-photo-shade" aria-hidden="true" />
        </div>

        <div className="hero-content container-wide">
          <div className="hero-labels" aria-hidden="true">
            <span>
              {site.descriptor}
              <br />
              {site.tagline}
            </span>
            <span className="text-right">
              Cash on delivery
              <br />
              Pay when it arrives
            </span>
          </div>

          <h1 id="hero-heading" className="hero-title">
            <span className="hero-line hero-line-1">
              <RiseText text="Everything" />
            </span>
            <span className="hero-line hero-line-2">
              <RiseText text="Mama loves," delayMs={180} />
            </span>
            <span className="hero-line hero-line-3">
              <RiseText text="and Mini" delayMs={380} className="text-brand italic" />
            </span>
            <span className="hero-line hero-line-4">
              <RiseText text="needs." delayMs={540} />
            </span>
          </h1>

          <div className="hero-foot">
            <div className="max-w-sm">
              <p lang="ur" dir="rtl" className="hero-urdu">
                محبت، خیال اور روزمرہ کی خوشیاں
              </p>
              <p className="mt-2 text-small text-ink-muted">
                Hand-picked baby care, toys, home and kitchen helpers, and a little self-care for
                you. Pay cash when it arrives.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href="/collections/new-arrivals">
                  Shop now
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="secondary" className="w-full sm:w-auto">
                <Link href="#shop-by-age">Shop by age</Link>
              </Button>
            </div>
          </div>
        </div>

        <div className="hero-caption container-wide" aria-hidden="true">
          <p className="hero-caption-text">
            Chosen the way an elder sister would choose for you: tried, trusted and fairly priced.
          </p>
          <span className="hero-caption-label">For Mama, Mini &amp; Home</span>
        </div>
      </div>
    </ScrollStage>
  );
}
