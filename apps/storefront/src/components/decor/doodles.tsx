import type { SVGProps } from 'react';

/** Small hand-drawn accents from the brand guide (star and heart dividers). Always decorative. */
type DoodleProps = SVGProps<SVGSVGElement>;

const base = { 'aria-hidden': true, focusable: false } as const;

export function Sparkle(props: DoodleProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...base} {...props}>
      <path d="M12 1.5c.6 5.4 3.6 8.9 9.5 10.5-5.9 1.6-8.9 5.1-9.5 10.5-.6-5.4-3.6-8.9-9.5-10.5C8.4 10.4 11.4 6.9 12 1.5Z" />
    </svg>
  );
}

export function HeartDoodle(props: DoodleProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...base}
      {...props}
    >
      <path d="M12 20s-7.5-4.6-7.5-10.1A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 7.5 2.3C19.5 15.4 12 20 12 20Z" />
    </svg>
  );
}

export function StarDoodle(props: DoodleProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinejoin="round"
      {...base}
      {...props}
    >
      <path d="m12 3.5 2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7L12 3.5Z" />
    </svg>
  );
}

/** A small row of star · heart · star used as a section divider. */
export function DoodleDivider({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`flex items-center justify-center gap-2 text-brand-mint ${className ?? ''}`}
    >
      <StarDoodle className="size-4" />
      <HeartDoodle className="size-5" />
      <StarDoodle className="size-4" />
    </div>
  );
}

/** Soft scarf-like curve echoing the logo's dupatta wrap; used for a section's bottom edge. */
export function DupattaCurve({
  className,
  fill = 'currentColor',
}: {
  className?: string;
  fill?: string;
}) {
  return (
    <svg viewBox="0 0 1440 80" preserveAspectRatio="none" className={className} {...base}>
      <path d="M0 48c180-34 360-46 560-24s380 54 560 46 240-30 320-46v56H0V48Z" fill={fill} />
    </svg>
  );
}
