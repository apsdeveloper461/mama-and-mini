import Image from 'next/image';

/** A small CSS-built toy block used as a light, brand-coloured 3D accent. */
export function ToyBlock({
  tone = 'mint',
  className = '',
}: {
  tone?: 'mint' | 'rose';
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`hero-cube hero-cube--${tone}${className ? ` ${className}` : ''}`}
    >
      <span className="hero-cube__face hero-cube__face--front">M</span>
      <span className="hero-cube__face hero-cube__face--top" />
      <span className="hero-cube__face hero-cube__face--side" />
    </div>
  );
}

/** Lifestyle-first hero image with soft, CSS 3D toy details in the guide's palette. */
export function HeroArt() {
  return (
    <div className="hero-art">
      <Image
        src="/images/home/hero-family.webp"
        alt="A mother holding her baby close in the afternoon light"
        fill
        priority
        sizes="(min-width: 1024px) 58vw, 100vw"
        className="hero-art__photo"
      />

      <div aria-hidden="true" className="hero-toy-stage">
        <ToyBlock tone="mint" />
        <ToyBlock tone="rose" />
        <span className="hero-sun-ball" />
        <span className="hero-art__sparkle">✦</span>
      </div>

      <div aria-hidden="true" className="hero-art__note">
        <span className="hero-art__note-star">✦</span>
        <span>
          <strong>Little things,</strong>
          <small>chosen with care</small>
        </span>
      </div>
    </div>
  );
}
