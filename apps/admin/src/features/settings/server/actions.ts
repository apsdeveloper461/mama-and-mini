'use server';

import { trustClaimsSettingSchema, type TrustClaimsSetting } from '@mm/contracts';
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
