'use server';

import {
  orderAddressUpdateSchema,
  orderCorrectionSchema,
  orderCourierUpdateSchema,
  orderNoteSchema,
  orderStatusChangeSchema,
  phoneCodBlockSchema,
  type AdminOrder,
  type OrderAddressUpdate,
  type OrderCorrection,
  type OrderCourierUpdate,
  type OrderStatusChange,
  type PhoneCodBlock,
  type StoreCityList,
} from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

const base = (orderNumber: string) => `/v1/admin/orders/${encodeURIComponent(orderNumber)}`;

async function send(
  orderNumber: string,
  path: string,
  method: 'POST' | 'PATCH',
  body: unknown,
): Promise<ActionResult<AdminOrder>> {
  try {
    const order = await adminApi<AdminOrder>(`${base(orderNumber)}/${path}`, { method, body });
    revalidatePath('/orders');
    revalidatePath(`/orders/${order.orderNumber}`);
    return { ok: true, data: order };
  } catch (error) {
    return failure(error);
  }
}

export async function changeOrderStatus(
  orderNumber: string,
  input: OrderStatusChange,
): Promise<ActionResult<AdminOrder>> {
  const parsed = orderStatusChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return send(orderNumber, 'status', 'POST', parsed.data);
}

export async function correctOrderStatus(
  orderNumber: string,
  input: OrderCorrection,
): Promise<ActionResult<AdminOrder>> {
  const parsed = orderCorrectionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return send(orderNumber, 'correction', 'POST', parsed.data);
}

export async function addOrderNote(
  orderNumber: string,
  note: string,
): Promise<ActionResult<AdminOrder>> {
  const parsed = orderNoteSchema.safeParse({ note });
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return send(orderNumber, 'notes', 'POST', parsed.data);
}

export async function updateOrderAddress(
  orderNumber: string,
  input: OrderAddressUpdate,
): Promise<ActionResult<AdminOrder>> {
  const parsed = orderAddressUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return send(orderNumber, 'address', 'PATCH', parsed.data);
}

export async function updateOrderCourier(
  orderNumber: string,
  input: OrderCourierUpdate,
): Promise<ActionResult<AdminOrder>> {
  const parsed = orderCourierUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return send(orderNumber, 'courier', 'PATCH', parsed.data);
}

/** Cities the store delivers to, for the address editor. */
export async function loadDeliveryCities(): Promise<ActionResult<StoreCityList['cities']>> {
  try {
    const list = await adminApi<StoreCityList>('/v1/admin/orders/cities');
    return { ok: true, data: list.cities };
  } catch (error) {
    return failure(error);
  }
}

export async function setPhoneCodBlock(
  orderNumber: string,
  input: PhoneCodBlock,
): Promise<ActionResult<AdminOrder>> {
  const parsed = phoneCodBlockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  return send(orderNumber, 'cod-block', 'POST', parsed.data);
}
