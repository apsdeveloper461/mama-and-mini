import { formatDateTimePK } from '@mm/utils';
import { emailButton, emailLayout, escapeHtml, type Email } from '../email/email-layout';

/** Account emails for customers: warm, short, one clear action (docs/PLAN.md §5.10, §11). */

export function verifyEmailEmail(input: { name: string; link: string }): Email {
  return {
    subject: 'Confirm your email for Mama & Mini',
    text: `Hi ${input.name},\n\nWelcome to Mama & Mini! Please confirm your email so we can send your order updates:\n${input.link}\n\nThe link works for 24 hours. If you didn't create an account, you can ignore this email.\n`,
    html: emailLayout(
      'Confirm your email',
      `Hi ${escapeHtml(input.name)},<br><br>Welcome to Mama &amp; Mini! Please confirm your email so we can send your order updates.<br><br>
${emailButton('Confirm my email', input.link)}<br><br>
The link works for 24 hours. If you didn't create an account, you can ignore this email.`,
    ),
  };
}

export function passwordResetEmail(input: { name: string; link: string }): Email {
  return {
    subject: 'Reset your Mama & Mini password',
    text: `Hi ${input.name},\n\nWe got a request to reset your password. Choose a new one here (the link works once, for 30 minutes):\n${input.link}\n\nIf you didn't ask for this, you can ignore this email — your password stays the same.\n`,
    html: emailLayout(
      'Reset your password',
      `Hi ${escapeHtml(input.name)},<br><br>We got a request to reset your password. The link works once, for 30 minutes.<br><br>
${emailButton('Choose a new password', input.link)}<br><br>
If you didn't ask for this, you can ignore this email — your password stays the same.`,
    ),
  };
}

export function passwordChangedEmail(input: { name: string; at: Date; helpLink: string }): Email {
  const when = formatDateTimePK(input.at);
  return {
    subject: 'Your Mama & Mini password was changed',
    text: `Hi ${input.name},\n\nYour password was changed on ${when}, and you were signed out on your other devices.\n\nIf this wasn't you, reset your password right away: ${input.helpLink}\n`,
    html: emailLayout(
      'Your password was changed',
      `Hi ${escapeHtml(input.name)},<br><br>Your password was changed on ${escapeHtml(when)}, and you were signed out on your other devices.<br><br>
If this wasn't you, reset your password right away.<br><br>
${emailButton('Reset my password', input.helpLink)}`,
    ),
  };
}
