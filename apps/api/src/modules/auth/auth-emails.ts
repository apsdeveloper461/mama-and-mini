import { palette } from '@mm/design-tokens';
import { formatDateTimePK } from '@mm/utils';

/**
 * Security emails for staff. Kept plain and short; branded order emails arrive with the
 * notifications feature (React Email templates).
 */
type Email = { subject: string; text: string; html: string };

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );

function layout(title: string, body: string): string {
  return `<!doctype html><html><body style="margin:0;background:${palette.cream};font-family:Arial,Helvetica,sans-serif;color:${palette['plum-900']}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:${palette.white};border-radius:16px;padding:32px">
<tr><td style="font-size:20px;font-weight:bold;color:${palette['rose-700']}">Mama &amp; Mini</td></tr>
<tr><td style="padding-top:16px;font-size:18px;font-weight:bold">${escape(title)}</td></tr>
<tr><td style="padding-top:12px;font-size:15px;line-height:1.6">${body}</td></tr>
</table></td></tr></table></body></html>`;
}

export function loginCodeEmail(input: {
  name: string;
  code: string;
  ip: string | null;
  at: Date;
}): Email {
  const when = formatDateTimePK(input.at);
  const where = input.ip ? ` from IP ${input.ip}` : '';
  return {
    subject: 'Your Mama & Mini admin sign-in code',
    text: `Hi ${input.name},\n\nYour sign-in code is ${input.code}. It expires in 10 minutes and works once.\n\nRequested on ${when}${where}.\nIf this wasn't you, don't share the code — change your password and tell the store owner.\n`,
    html: layout(
      'Your sign-in code',
      `Hi ${escape(input.name)},<br><br>Use this code to finish signing in. It expires in 10 minutes and works once.
<div style="margin:20px 0;font-size:32px;letter-spacing:8px;font-weight:bold">${escape(input.code)}</div>
Requested on ${escape(when)}${escape(where)}.<br><br>If this wasn't you, don't share the code — change your password and tell the store owner.`,
    ),
  };
}

export function inviteEmail(input: {
  name: string;
  link: string;
  invitedBy: string;
  expiresAt: Date;
}): Email {
  return {
    subject: "You're invited to the Mama & Mini admin",
    text: `Hi ${input.name},\n\n${input.invitedBy} invited you to the Mama & Mini admin. Set your password here (link expires ${formatDateTimePK(input.expiresAt)}):\n${input.link}\n`,
    html: layout(
      "You're invited",
      `Hi ${escape(input.name)},<br><br>${escape(input.invitedBy)} invited you to the Mama &amp; Mini admin.<br><br>
<a href="${escape(input.link)}" style="display:inline-block;background:${palette['rose-600']};color:${palette.white};padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">Set your password</a><br><br>
This link works once and expires ${escape(formatDateTimePK(input.expiresAt))}.`,
    ),
  };
}

export function lockoutEmail(input: { name: string; minutes: number; ip: string | null }): Email {
  const where = input.ip ? ` (last attempt from IP ${input.ip})` : '';
  return {
    subject: 'Mama & Mini admin sign-in paused',
    text: `Hi ${input.name},\n\nWe paused sign-in to your admin account for ${input.minutes} minutes after several failed attempts${where}.\nIf this wasn't you, change your password as soon as you can and tell the store owner.\n`,
    html: layout(
      'Sign-in paused',
      `Hi ${escape(input.name)},<br><br>We paused sign-in to your admin account for ${input.minutes} minutes after several failed attempts${escape(where)}.<br><br>If this wasn't you, change your password as soon as you can and tell the store owner.`,
    ),
  };
}
