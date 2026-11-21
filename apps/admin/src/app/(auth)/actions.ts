'use server';

import {
  acceptInviteRequestSchema,
  adminLoginRequestSchema,
  adminVerifyRequestSchema,
  type AdminLoginResponse,
  type SessionTokens,
} from '@mm/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, adminApi } from '@/lib/api';
import { authErrorMessage } from '@/lib/auth-messages';
import { COOKIES, COOKIE_BASE, clearSession, expireCookie, writeSession } from '@/lib/session';

export type LoginState =
  | {
      step: 'credentials';
      email?: string;
      error?: string;
      fieldErrors?: Partial<Record<'email' | 'password', string>>;
    }
  | {
      step: 'verify';
      challengeId: string;
      maskedEmail: string;
      expiresAt: string;
      resendAvailableAt: string;
      error?: string;
      notice?: string;
    };

/** Only same-app paths are allowed after sign-in (no open redirects). */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === 'string' ? value : '/';
  return next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';
}

export async function submitCredentials(
  _previous: LoginState,
  form: FormData,
): Promise<LoginState> {
  const parsed = adminLoginRequestSchema.safeParse({
    email: form.get('email'),
    password: form.get('password'),
  });
  const email = typeof form.get('email') === 'string' ? (form.get('email') as string) : '';
  if (!parsed.success) {
    const fieldErrors: Partial<Record<'email' | 'password', string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === 'email' || key === 'password') && !fieldErrors[key])
        fieldErrors[key] = issue.message;
    }
    return { step: 'credentials', email, fieldErrors };
  }

  let result: AdminLoginResponse;
  try {
    result = await adminApi<AdminLoginResponse>('/v1/admin/auth/login', {
      method: 'POST',
      body: parsed.data,
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError)
      return { step: 'credentials', email, error: authErrorMessage(error.problem) };
    throw error;
  }

  const store = await cookies();
  if (result.step === 'session') {
    writeSession(store, result.tokens);
    redirect(safeNext(form.get('next')));
  }
  // The binding token stays server-side in an httpOnly cookie; only this browser can use the code.
  store.set(COOKIES.challenge, result.bindingToken, {
    ...COOKIE_BASE,
    expires: new Date(result.expiresAt),
  });
  return {
    step: 'verify',
    challengeId: result.challengeId,
    maskedEmail: result.maskedEmail,
    expiresAt: result.expiresAt,
    resendAvailableAt: result.resendAvailableAt,
  };
}

export async function submitCode(previous: LoginState, form: FormData): Promise<LoginState> {
  if (previous.step !== 'verify') return { step: 'credentials' };
  const store = await cookies();
  const parsed = adminVerifyRequestSchema.safeParse({
    challengeId: previous.challengeId,
    bindingToken: store.get(COOKIES.challenge)?.value,
    code: form.get('code'),
  });
  if (!parsed.success) {
    const codeIssue = parsed.error.issues.find((issue) => issue.path[0] === 'code');
    return {
      ...previous,
      notice: undefined,
      error: codeIssue?.message ?? 'Start again to get a new code.',
    };
  }

  let tokens: SessionTokens;
  try {
    tokens = await adminApi<SessionTokens>('/v1/admin/auth/login/verify', {
      method: 'POST',
      body: parsed.data,
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError)
      return { ...previous, notice: undefined, error: authErrorMessage(error.problem) };
    throw error;
  }
  expireCookie(store, COOKIES.challenge);
  writeSession(store, tokens);
  redirect(safeNext(form.get('next')));
}

export async function resendCode(previous: LoginState): Promise<LoginState> {
  if (previous.step !== 'verify') return previous;
  const store = await cookies();
  try {
    const result = await adminApi<{ expiresAt: string; resendAvailableAt: string }>(
      '/v1/admin/auth/login/resend',
      {
        method: 'POST',
        body: {
          challengeId: previous.challengeId,
          bindingToken: store.get(COOKIES.challenge)?.value ?? '',
        },
        auth: false,
      },
    );
    store.set(COOKIES.challenge, store.get(COOKIES.challenge)?.value ?? '', {
      ...COOKIE_BASE,
      expires: new Date(result.expiresAt),
    });
    return {
      ...previous,
      ...result,
      error: undefined,
      notice: 'We sent a new code. The previous one no longer works.',
    };
  } catch (error) {
    if (error instanceof ApiError)
      return { ...previous, notice: undefined, error: authErrorMessage(error.problem) };
    throw error;
  }
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  const refreshToken = store.get(COOKIES.refresh)?.value;
  if (refreshToken) {
    await adminApi('/v1/admin/auth/logout', {
      method: 'POST',
      body: { refreshToken },
      auth: false,
    }).catch(() => undefined);
  }
  clearSession(store);
  redirect('/login?signedOut=1');
}

export type InviteState = {
  error?: string;
  fieldErrors?: Partial<Record<'password' | 'confirm', string>>;
};

export async function acceptInvite(_previous: InviteState, form: FormData): Promise<InviteState> {
  const password = form.get('password');
  if (password !== form.get('confirm'))
    return { fieldErrors: { confirm: "The passwords don't match." } };
  const parsed = acceptInviteRequestSchema.safeParse({ token: form.get('token'), password });
  if (!parsed.success) {
    const passwordIssue = parsed.error.issues.find((issue) => issue.path[0] === 'password');
    if (passwordIssue) return { fieldErrors: { password: passwordIssue.message } };
    return { error: 'This invite link is incomplete. Open it again from your email.' };
  }
  try {
    await adminApi('/v1/admin/auth/invites/accept', {
      method: 'POST',
      body: parsed.data,
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      const field = error.problem.errors?.find((e) => e.path === 'password');
      if (field) return { fieldErrors: { password: field.message } };
      return { error: authErrorMessage(error.problem) };
    }
    throw error;
  }
  redirect('/login?invited=1');
}

/** The code step posts one form with two buttons: verify, or ask for a new code. */
export async function verifyOrResend(previous: LoginState, form: FormData): Promise<LoginState> {
  return form.get('intent') === 'resend' ? resendCode(previous) : submitCode(previous, form);
}
