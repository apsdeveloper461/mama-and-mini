'use server';

import {
  customerCodBlockSchema,
  customerNoteSchema,
  customerStatusChangeSchema,
  type AdminCustomer,
  type CustomerCodBlock,
  type CustomerStatusChange,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

async function send(id: string, path: string, body: unknown): Promise<ActionResult<AdminCustomer>> {
  try {
    const customer = await adminApi<AdminCustomer>(
      `/v1/admin/customers/${encodeURIComponent(id)}/${path}`,
      { method: 'POST', body },
    );
    revalidatePath('/customers');
    revalidatePath(`/customers/${id}`);
    return { ok: true, data: customer };
  } catch (error) {
    return failure(error);
  }
}

export async function addCustomerNote(id: string, note: string) {
  const parsed = customerNoteSchema.safeParse({ note });
  if (!parsed.success) {
    return { ok: false as const, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  }
  return send(id, 'notes', parsed.data);
}

export async function setCustomerStatus(id: string, input: CustomerStatusChange) {
  const parsed = customerStatusChangeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  }
  return send(id, 'status', parsed.data);
}

export async function setCustomerCodBlock(id: string, input: CustomerCodBlock) {
  const parsed = customerCodBlockSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  }
  return send(id, 'cod-block', parsed.data);
}

export async function signCustomerOut(id: string) {
  return send(id, 'sign-out', {});
}
