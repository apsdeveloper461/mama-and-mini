'use server';

import { adminPromoInputSchema, type AdminPromo, type AdminPromoInput } from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

const ID = /^[0-9a-f-]{36}$/i;

export async function createPromo(input: AdminPromoInput): Promise<ActionResult<AdminPromo>> {
  const parsed = adminPromoInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const promo = await adminApi<AdminPromo>('/v1/admin/promo-codes', {
      method: 'POST',
      body: parsed.data,
    });
    revalidatePath('/promo-codes');
    return { ok: true, data: promo };
  } catch (error) {
    return failure(error);
  }
}

export async function updatePromo(
  id: string,
  input: AdminPromoInput,
  version: number,
): Promise<ActionResult<AdminPromo>> {
  if (!ID.test(id)) return { ok: false, error: 'Promo code not found.' };
  const parsed = adminPromoInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const promo = await adminApi<AdminPromo>(`/v1/admin/promo-codes/${id}`, {
      method: 'PUT',
      body: { promo: parsed.data, version },
    });
    revalidatePath('/promo-codes');
    revalidatePath(`/promo-codes/${id}`);
    return { ok: true, data: promo };
  } catch (error) {
    return failure(error);
  }
}
