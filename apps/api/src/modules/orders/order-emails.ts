import type { OrderStatus } from '@mm/contracts';
import { palette } from '@mm/design-tokens';
import { formatPKR } from '@mm/utils';
import { emailButton, emailLayout, escapeHtml, type Email } from '../email/email-layout';

/**
 * One customer email per order status (docs/PLAN.md §11): warm, short, one clear action — the
 * tracking page. Staff can add a personal message, shown as its own paragraph.
 */
export interface OrderEmailInput {
  status: OrderStatus;
  name: string;
  orderNumber: string;
  totalMinor: number;
  trackLink: string;
  courier: { name: string; trackingNumber: string } | null;
  etaDays: { min: number; max: number } | null;
  customerMessage: string | null;
  /** Where a signed-in customer reviews what they bought; used by the delivered email. */
  reviewLink?: string | null;
}

type Copy = { subject: string; title: string; body: string[] };

function copyFor(input: OrderEmailInput): Copy {
  const n = input.orderNumber;
  const total = formatPKR(input.totalMinor);
  switch (input.status) {
    case 'pending_confirmation':
      return {
        subject: `We got your order ${n}`,
        title: 'Thank you for your order!',
        body: [
          `Your order ${n} for ${total} is placed. Our team will call or WhatsApp you shortly to confirm it, so please keep your phone nearby.`,
          'You pay in cash when it arrives, and you can open the parcel to check it before you pay.',
        ],
      };
    case 'confirmed':
      return {
        subject: `Order ${n} is confirmed`,
        title: 'Your order is confirmed',
        body: [
          `Thank you for confirming. We are getting order ${n} ready${input.etaDays ? ` — it usually arrives in ${input.etaDays.min}–${input.etaDays.max} days` : ''}.`,
        ],
      };
    case 'packed':
      return {
        subject: `Order ${n} is packed`,
        title: 'Your order is packed',
        body: [`Order ${n} is packed with care and will be handed to the courier soon.`],
      };
    case 'shipped':
      return {
        subject: `Order ${n} is on its way`,
        title: 'Your order is on its way',
        body: [
          input.courier
            ? `Order ${n} is with ${input.courier.name}. Your tracking number is ${input.courier.trackingNumber}.`
            : `Order ${n} is with the courier.`,
          `Please keep ${total} ready in cash. You can open the parcel and check it before you pay.`,
        ],
      };
    case 'delivery_failed':
      return {
        subject: `We couldn't deliver order ${n}`,
        title: 'We missed you',
        body: [
          `The courier couldn't deliver order ${n}. We'll contact you to arrange another try — or reply to this email or message us on WhatsApp with a good time.`,
        ],
      };
    case 'delivered':
      return {
        subject: `Order ${n} is delivered`,
        title: 'Your order is delivered',
        body: [
          `Order ${n} has been delivered. We hope you love it!`,
          "If anything isn't right, tell us within the return window and we'll make it right.",
          ...(input.reviewLink
            ? [
                'When you have a minute, a short review (a photo too, if you like) helps other moms choose.',
              ]
            : []),
        ],
      };
    case 'return_requested':
      return {
        subject: `Return started for order ${n}`,
        title: 'Your return is started',
        body: [
          `We've noted your return for order ${n}. We'll share how to send it back, or arrange a pick-up where we can.`,
        ],
      };
    case 'returned':
      return {
        subject: `We received your return for ${n}`,
        title: 'Your return has arrived',
        body: [
          `We have received the items from order ${n}. If a refund is due, we'll send it shortly.`,
        ],
      };
    case 'refunded':
      return {
        subject: `Refund sent for order ${n}`,
        title: 'Your refund is on its way',
        body: [
          `We have sent the refund for order ${n}. Depending on your bank or wallet, it can take a few working days to show.`,
        ],
      };
    case 'cancelled':
      return {
        subject: `Order ${n} is cancelled`,
        title: 'Your order is cancelled',
        body: [
          `Order ${n} has been cancelled and you won't be charged. If this was a mistake, you're always welcome to order again.`,
        ],
      };
  }
}

export function orderStatusEmail(input: OrderEmailInput): Email {
  const copy = copyFor(input);
  const message = input.customerMessage?.trim() || null;
  const paragraphs = [`Hi ${input.name},`, ...copy.body, ...(message ? [message] : [])];
  // The delivered email's one action becomes "Write a review" for customers with an account.
  const action =
    input.status === 'delivered' && input.reviewLink
      ? { label: 'Write a review', href: input.reviewLink }
      : { label: 'Track your order', href: input.trackLink };
  const text = `${paragraphs.join('\n\n')}\n\n${action.label}: ${action.href}\n\nWith love,\nMama & Mini\n`;
  const paragraph = (p: string) => `<p style="margin:0 0 12px">${escapeHtml(p)}</p>`;
  const html = emailLayout(
    copy.title,
    `${[`Hi ${input.name},`, ...copy.body].map(paragraph).join('')}${
      message
        ? `<p style="margin:0 0 12px;padding:12px;border-radius:12px;background:${palette['berry-50']}">${escapeHtml(message)}</p>`
        : ''
    }${emailButton(action.label, action.href)}`,
  );
  return { subject: copy.subject, text, html };
}
