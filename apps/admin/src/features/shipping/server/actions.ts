'use server';

import {
  shippingCityCreateSchema,
  shippingCityUpdateSchema,
  shippingZoneInputSchema,
  type AdminShippingCity,
  type AdminShippingZone,
  type ShippingCityCreate,
  type ShippingCityUpdate,
  type ShippingZoneInput,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

const base = '/v1/admin/shipping';

/** Creates a zone (id null) or saves an existing one; the storefront estimate refreshes. */
export async function saveZone(
  id: string | null,
  input: ShippingZoneInput,
): Promise<ActionResult<AdminShippingZone>> {
  const parsed = shippingZoneInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const zone = await adminApi<AdminShippingZone>(
      id ? `${base}/zones/${encodeURIComponent(id)}` : `${base}/zones`,
      { method: id ? 'PUT' : 'POST', body: parsed.data },
    );
    revalidatePath('/shipping');
    return { ok: true, data: zone };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteZone(id: string): Promise<ActionResult> {
  try {
    await adminApi(`${base}/zones/${encodeURIComponent(id)}`, { method: 'DELETE' });
    revalidatePath('/shipping');
    return { ok: true, data: undefined };
  } catch (error) {
    return failure(error);
  }
}

export async function addCity(input: ShippingCityCreate): Promise<ActionResult<AdminShippingCity>> {
  const parsed = shippingCityCreateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const city = await adminApi<AdminShippingCity>(`${base}/cities`, {
      method: 'POST',
      body: parsed.data,
    });
    revalidatePath('/shipping');
    return { ok: true, data: city };
  } catch (error) {
    return failure(error);
  }
}

export async function updateCity(
  id: string,
  input: ShippingCityUpdate,
): Promise<ActionResult<AdminShippingCity>> {
  const parsed = shippingCityUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const city = await adminApi<AdminShippingCity>(`${base}/cities/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: parsed.data,
    });
    revalidatePath('/shipping');
    return { ok: true, data: city };
  } catch (error) {
    return failure(error);
  }
}
