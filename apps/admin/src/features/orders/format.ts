import { RISK_FLAG_LABELS, type RiskFlag } from '@mm/contracts';

/** "12 min", "3 h", "2 d" since the order was placed — how long it has waited. */
export function waitingFor(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

export function riskFlagLabel(flag: string): string {
  return RISK_FLAG_LABELS[flag as RiskFlag] ?? flag.replace(/_/g, ' ');
}

/** WhatsApp chat with the customer (digits only, no plus). */
export function whatsappLink(phoneE164: string, text?: string): string {
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${phoneE164.replace(/\D/g, '')}${query}`;
}
