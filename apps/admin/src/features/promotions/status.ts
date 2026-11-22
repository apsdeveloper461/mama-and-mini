import type { PromoStatus } from '@mm/contracts';

export const PROMO_STATUS_TONES = {
  active: 'success',
  scheduled: 'info',
  expired: 'neutral',
  used_up: 'warning',
  disabled: 'neutral',
} as const satisfies Record<PromoStatus, string>;

/** "1 Dec 2026 – 31 Dec 2026", "Until …", "From …" or "No end date". */
export function promoDates(startsOn: string | null, endsOn: string | null): string {
  const day = (value: string) => {
    const [year, month, date] = value.split('-').map(Number) as [number, number, number];
    const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
    return `${date} ${months[month - 1]} ${year}`;
  };
  if (startsOn && endsOn) return `${day(startsOn)} – ${day(endsOn)}`;
  if (endsOn) return `Until ${day(endsOn)}`;
  if (startsOn) return `From ${day(startsOn)}`;
  return 'No end date';
}
