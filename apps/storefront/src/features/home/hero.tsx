import { Button } from '@mm/ui';
import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { site } from '@/lib/site';

/** A quiet, photo-led welcome with the main shopping paths visible before the first scroll. */
export function Hero() {
  return (
    <section className="home-hero" aria-labelledby="hero-heading">
      <div className="home-hero__photo" aria-hidden="true">
        <Image
          src="/images/home/hero-mother-daughter.webp"
          alt=""
          fill
          priority
          sizes="100vw"
          className="home-hero__image object-cover object-[72%_30%]"
        />
        <div className="home-hero__shade" />
      </div>

      <div className="home-hero__inner container-wide">
        <div className="home-hero__copy">
          <p className="home-hero__eyebrow">{site.descriptor}</p>
          <h1 id="hero-heading" className="home-hero__title">
            <span>Everyday finds</span>
            <span>
              for Mama &amp; <em>Mini</em>
            </span>
          </h1>
          <p lang="ur" dir="rtl" className="home-hero__urdu">
            محبت، خیال اور روزمرہ کی خوشیاں
          </p>
          <p className="home-hero__description">
            Hand-picked baby care, toys, home and kitchen helpers, and a little self-care for you.
          </p>
          <div className="home-hero__actions">
            <Button asChild size="lg">
              <Link href="/collections/new-arrivals">
                Shop new arrivals
                <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="#shop-by-age">Shop by age</Link>
            </Button>
          </div>
          <p className="home-hero__note">Cash on delivery · Pay when it arrives</p>
        </div>
      </div>
    </section>
  );
}
