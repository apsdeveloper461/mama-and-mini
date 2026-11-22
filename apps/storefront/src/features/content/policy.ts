/**
 * The facts the help and policy pages state, kept in one place so a change is made once
 * (docs/PLAN.md §6.3, §14.7 items 3, 5 and 6). The owner confirms these before launch; each value
 * here matches the plan's recommended starting point.
 */
export const POLICY = {
  /** Matches the "7-day easy returns" trust claim. */
  returnDays: 7,
  /** Hours to report a damaged, wrong or missing item after delivery. */
  reportIssueHours: 48,
  /** Working days for a refund to reach the customer once the return is approved. */
  refundWorkingDays: '5–7',
  refundMethods: ['Bank transfer', 'Easypaisa', 'JazzCash'],
  /** Usual delivery time; the exact time for a city comes from its delivery zone. */
  deliveryDays: '2–5 working days',
  remoteDeliveryDays: '5–7 working days',
  supportHours: 'Monday to Saturday, 10 am – 7 pm',
  /** Shown on the privacy page as the date the policy last changed. */
  policyUpdated: '22 November 2026',
} as const;

export const LAST_UPDATED_LABEL = `Last updated ${POLICY.policyUpdated}`;
