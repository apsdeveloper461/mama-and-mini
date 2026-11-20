/** All customer- and admin-facing times are shown in Pakistan time. */
export const STORE_TIME_ZONE = 'Asia/Karachi';

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: STORE_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: STORE_TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

type DateInput = Date | string | number;

function toDate(value: DateInput): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError('Invalid date');
  return date;
}

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((p) => p.type === type)?.value ?? '';
}

/** "20 Nov 2026" */
export function formatDatePK(value: DateInput): string {
  const parts = DATE_FORMAT.formatToParts(toDate(value));
  return `${part(parts, 'day')} ${part(parts, 'month')} ${part(parts, 'year')}`;
}

/** "3:45 pm" */
export function formatTimePK(value: DateInput): string {
  const parts = TIME_FORMAT.formatToParts(toDate(value));
  return `${part(parts, 'hour')}:${part(parts, 'minute')} ${part(parts, 'dayPeriod').toLowerCase()}`;
}

/** "20 Nov 2026, 3:45 pm" */
export function formatDateTimePK(value: DateInput): string {
  return `${formatDatePK(value)}, ${formatTimePK(value)}`;
}
