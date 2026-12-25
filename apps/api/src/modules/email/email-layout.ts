import { palette } from '@mm/design-tokens';

/**
 * Plain, accessible transactional email building blocks. Branded order emails arrive with the
 * notifications feature (React Email templates); these cover security and account emails.
 */
export type Email = { subject: string; text: string; html: string };

export const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );

/** `body` is trusted HTML assembled by the caller; escape every interpolated value in it. */
export function emailLayout(title: string, body: string): string {
  return `<!doctype html><html><body style="margin:0;background:${palette['gray-50']};font-family:Arial,Helvetica,sans-serif;color:${palette['gray-900']}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:${palette.white};border-radius:16px;padding:32px">
<tr><td style="font-size:20px;font-weight:bold;color:${palette['berry-700']}">Mama &amp; Mini</td></tr>
<tr><td style="padding-top:16px;font-size:18px;font-weight:bold">${escapeHtml(title)}</td></tr>
<tr><td style="padding-top:12px;font-size:15px;line-height:1.6">${body}</td></tr>
</table></td></tr></table></body></html>`;
}

/** The one call-to-action per email: accessible raspberry pill with white text. */
export function emailButton(label: string, href: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${palette['berry-600']};color:${palette.white};padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">${escapeHtml(label)}</a>`;
}
