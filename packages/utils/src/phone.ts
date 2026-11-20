/**
 * Pakistani mobile numbers: national form 03XX XXXXXXX, international +92 3XX XXXXXXX.
 * Everything is normalised to E.164 (+923XXXXXXXXX) before it reaches the API or database.
 */
const SUBSCRIBER = /^3\d{9}$/;

export function normalizePhonePK(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, '');
  let rest: string | null = null;

  if (digits.startsWith('+92')) rest = digits.slice(3);
  else if (digits.startsWith('0092')) rest = digits.slice(4);
  else if (digits.startsWith('92') && digits.length === 12) rest = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) rest = digits.slice(1);
  else if (digits.length === 10) rest = digits;

  if (rest === null || !SUBSCRIBER.test(rest)) return null;
  return `+92${rest}`;
}

export function isValidPhonePK(input: string): boolean {
  return normalizePhonePK(input) !== null;
}

/** "+923001234567" → "0300 1234567" */
export function formatPhonePK(e164: string): string {
  const normalized = normalizePhonePK(e164);
  if (!normalized) return e164;
  const national = `0${normalized.slice(3)}`;
  return `${national.slice(0, 4)} ${national.slice(4)}`;
}

/** "+923001234567" → "0300 ***4567" — used in admin lists and order lookups. */
export function maskPhonePK(e164: string): string {
  const normalized = normalizePhonePK(e164);
  if (!normalized) return '***';
  const formatted = formatPhonePK(normalized);
  return `${formatted.slice(0, 5)}***${formatted.slice(-4)}`;
}
