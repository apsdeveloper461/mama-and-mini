'use server';

import {
  orderEmailSettingsSchema,
  trustClaimsSettingSchema,
  type OrderEmailSettings,
  type TrustClaimsSetting,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

/** Owners only (settings:write); the storefront refreshes as soon as this is saved. */
export async function saveTrustClaims(
  input: TrustClaimsSetting,
): Promise<ActionResult<TrustClaimsSetting>> {
  const parsed = trustClaimsSettingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const saved = await adminApi<TrustClaimsSetting>('/v1/admin/settings/trust-claims', {
      method: 'PUT',
      body: parsed.data,
    });
    revalidatePath('/settings');
    return { ok: true, data: saved };
  } catch (error) {
    return failure(error);
  }
}

/** Owners only (settings:write): which order statuses email the customer. */
export async function saveOrderEmails(
  input: OrderEmailSettings,
): Promise<ActionResult<OrderEmailSettings>> {
  const parsed = orderEmailSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const saved = await adminApi<OrderEmailSettings>('/v1/admin/settings/order-emails', {
      method: 'PUT',
      body: parsed.data,
    });
    revalidatePath('/settings');
    return { ok: true, data: saved };
  } catch (error) {
    return failure(error);
  }
}
