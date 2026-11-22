'use server';

import { safeNextPath } from '@mm/bff';
import {
  customerLoginRequestSchema,
  customerRegisterRequestSchema,
  forgotPasswordRequestSchema,
  resetPasswordRequestSchema,
  type CustomerSessionResponse,
} from '@mm/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { ApiError, storeApi } from '@/lib/api/server';
import { mergeGuestCart } from '@/features/cart/server/cart-session';
import { SESSION_COOKIES, customerSession } from '@/lib/session/cookies';
import { accountErrorMessage } from '../messages';

export type FormState<Field extends string = string> = {
  error?: string;
  fieldErrors?: Partial<Record<Field, string>>;
  /** Echoed back so the form keeps what the customer typed (never the password). */
  values?: Partial<Record<Field, string>>;
  done?: boolean;
};

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

/** First message per field, from contract validation or the API's field errors. */
function fieldErrors<Field extends string>(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? '') as Field;
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

function fromApiError<Field extends string>(
  error: unknown,
  values: Partial<Record<Field, string>>,
): FormState<Field> {
  if (!(error instanceof ApiError)) throw error;
  const fields = fieldErrors<Field>(
    (error.problem.errors ?? []).map((e) => ({ path: [e.path], message: e.message })),
  );
  return Object.keys(fields).length > 0
    ? { fieldErrors: fields, values }
    : { error: accountErrorMessage(error.problem), values };
}

async function startSession(session: CustomerSessionResponse): Promise<void> {
  customerSession.write(await cookies(), session.tokens);
  // Whatever they added as a guest comes with them into their account.
  await mergeGuestCart(session.tokens.accessToken);
}

type LoginField = keyof z.input<typeof customerLoginRequestSchema>;

export async function signIn(
  _: FormState<LoginField>,
  form: FormData,
): Promise<FormState<LoginField>> {
  const values = { email: text(form, 'email') };
  const parsed = customerLoginRequestSchema.safeParse({
    email: values.email,
    password: text(form, 'password'),
  });
  if (!parsed.success) {
    return { fieldErrors: fieldErrors<LoginField>(parsed.error.issues), values };
  }
  try {
    await startSession(
      await storeApi<CustomerSessionResponse>('/v1/store/auth/login', {
        method: 'POST',
        body: parsed.data,
        auth: false,
      }),
    );
  } catch (error) {
    return fromApiError<LoginField>(error, values);
  }
  redirect(safeNextPath(form.get('next'), '/account'));
}

type RegisterField = keyof z.input<typeof customerRegisterRequestSchema>;

export async function register(
  _: FormState<RegisterField>,
  form: FormData,
): Promise<FormState<RegisterField>> {
  const values = {
    name: text(form, 'name'),
    email: text(form, 'email'),
    phone: text(form, 'phone'),
  };
  const parsed = customerRegisterRequestSchema.safeParse({
    ...values,
    password: text(form, 'password'),
    marketingOptIn: form.get('marketingOptIn') === 'on',
  });
  if (!parsed.success) {
    return { fieldErrors: fieldErrors<RegisterField>(parsed.error.issues), values };
  }
  try {
    await startSession(
      await storeApi<CustomerSessionResponse>('/v1/store/auth/register', {
        method: 'POST',
        body: parsed.data,
        auth: false,
      }),
    );
  } catch (error) {
    return fromApiError<RegisterField>(error, values);
  }
  redirect(safeNextPath(form.get('next'), '/account?welcome=1'));
}

export async function requestPasswordReset(
  _: FormState<'email'>,
  form: FormData,
): Promise<FormState<'email'>> {
  const values = { email: text(form, 'email') };
  const parsed = forgotPasswordRequestSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors<'email'>(parsed.error.issues), values };
  try {
    await storeApi('/v1/store/auth/password/forgot', {
      method: 'POST',
      body: parsed.data,
      auth: false,
    });
  } catch (error) {
    return fromApiError<'email'>(error, values);
  }
  // Same answer whether or not an account exists.
  return { done: true, values };
}

export async function resetPassword(
  _: FormState<'password' | 'token'>,
  form: FormData,
): Promise<FormState<'password' | 'token'>> {
  const parsed = resetPasswordRequestSchema.safeParse({
    token: text(form, 'token'),
    password: text(form, 'password'),
  });
  if (!parsed.success) {
    return { fieldErrors: fieldErrors<'password' | 'token'>(parsed.error.issues) };
  }
  try {
    await startSession(
      await storeApi<CustomerSessionResponse>('/v1/store/auth/password/reset', {
        method: 'POST',
        body: parsed.data,
        auth: false,
      }),
    );
  } catch (error) {
    return fromApiError<'password' | 'token'>(error, {});
  }
  redirect('/account?reset=1');
}

export async function resendVerification(_: FormState): Promise<FormState> {
  try {
    await storeApi('/v1/me/verify-email', { method: 'POST' });
  } catch (error) {
    return fromApiError(error, {});
  }
  return { done: true };
}

/** Revokes the session at the API, then clears the cookies even if the API can't be reached. */
export async function signOut(): Promise<never> {
  const store = await cookies();
  const refreshToken = store.get(SESSION_COOKIES.refresh)?.value;
  if (refreshToken) {
    await storeApi('/v1/store/auth/logout', {
      method: 'POST',
      body: { refreshToken },
      auth: false,
    }).catch(() => undefined);
  }
  customerSession.clear(store);
  redirect('/account/login?signedOut=1');
}
