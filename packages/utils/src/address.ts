/**
 * "Near Liberty Market" for an address's landmark line. Many people already type "near …", so the
 * word is added only when it isn't there.
 */
export function landmarkLine(landmark: string): string {
  const trimmed = landmark.trim();
  return /^near\b/i.test(trimmed) ? trimmed : `Near ${trimmed}`;
}
