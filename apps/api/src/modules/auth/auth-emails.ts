import { formatDateTimePK } from '@mm/utils';
import {
  emailButton,
  emailLayout as layout,
  escapeHtml as escape,
  type Email,
} from '../email/email-layout';

/** Security emails for staff. */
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
${emailButton('Set your password', input.link)}<br><br>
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
