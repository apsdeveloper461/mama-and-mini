'use client';

import { CUSTOMER_PASSWORD_MIN } from '@mm/contracts';
import {
  Alert,
  Button,
  Checkbox,
  EmailInput,
  Field,
  FormErrorSummary,
  Input,
  PasswordInput,
  PhoneInputPK,
} from '@mm/ui';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import {
  register,
  requestPasswordReset,
  resetPassword,
  signIn,
  type FormState,
} from '../server/actions';

const linkClass = 'font-medium text-link underline underline-offset-4 hover:text-ink';

export function SignInForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action, pending] = useActionState(signIn, {} as FormState<'email' | 'password'>);
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {notice && !state.error ? <Alert tone="info">{notice}</Alert> : null}
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field label="Email" error={state.fieldErrors?.email} required>
        <EmailInput name="email" autoComplete="email" defaultValue={state.values?.email} />
      </Field>
      <Field label="Password" error={state.fieldErrors?.password} required>
        <PasswordInput name="password" autoComplete="current-password" />
      </Field>
      <div className="-mt-3 text-small">
        <Link
          href="/account/forgot-password"
          className={`inline-flex min-h-11 items-center ${linkClass}`}
        >
          Forgot your password?
        </Link>
      </div>
      <Button type="submit" size="lg" fullWidth loading={pending} loadingLabel="Signing you in">
        Sign in
      </Button>
    </form>
  );
}

type RegisterField = 'name' | 'email' | 'phone' | 'password';
const REGISTER_FIELDS: RegisterField[] = ['name', 'email', 'phone', 'password'];

export function RegisterForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(register, {} as FormState<RegisterField>);
  const [email, setEmail] = useState(state.values?.email ?? '');
  const summary = REGISTER_FIELDS.flatMap((field) => {
    const message = state.fieldErrors?.[field];
    return message ? [{ fieldId: `register-${field}`, message }] : [];
  });
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormErrorSummary errors={summary} focusKey={state} />
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field id="register-name" label="Full name" error={state.fieldErrors?.name} required>
        <Input name="name" autoComplete="name" defaultValue={state.values?.name} />
      </Field>
      <Field
        id="register-email"
        label="Email"
        hint="Your order updates are sent here."
        error={state.fieldErrors?.email}
        required
      >
        <EmailInput
          name="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          onSuggestionAccept={setEmail}
        />
      </Field>
      <Field
        id="register-phone"
        label="Mobile number"
        hint="We call or WhatsApp to confirm Cash on Delivery orders."
        error={state.fieldErrors?.phone}
        required
      >
        <PhoneInputPK name="phone" defaultValue={state.values?.phone} />
      </Field>
      <Field
        id="register-password"
        label="Password"
        hint={`At least ${CUSTOMER_PASSWORD_MIN} characters. A short phrase works well.`}
        error={state.fieldErrors?.password}
        required
      >
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <Checkbox
        name="marketingOptIn"
        label="Email me about new arrivals and offers"
        description="At most one email a week. You can stop any time."
      />
      <Button
        type="submit"
        size="lg"
        fullWidth
        loading={pending}
        loadingLabel="Creating your account"
      >
        Create account
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {} as FormState<'email'>);
  if (state.done) {
    return (
      <Alert tone="success" title="Check your email">
        If there&apos;s an account for <strong>{state.values?.email}</strong>, we&apos;ve sent a
        link to choose a new password. It works for 30 minutes. Don&apos;t forget to check your spam
        folder.
      </Alert>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      <Field label="Email" error={state.fieldErrors?.email} required>
        <EmailInput name="email" autoComplete="email" defaultValue={state.values?.email} />
      </Field>
      <Button type="submit" size="lg" fullWidth loading={pending} loadingLabel="Sending the link">
        Send reset link
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(
    resetPassword,
    {} as FormState<'password' | 'token'>,
  );
  const linkProblem = state.fieldErrors?.token ?? (token ? undefined : 'missing');
  if (linkProblem) {
    return (
      <Alert tone="error" title="This link doesn't work">
        It may be incomplete or expired.{' '}
        <Link href="/account/forgot-password" className={linkClass}>
          Ask for a new link
        </Link>
        .
      </Alert>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {state.error ? (
        <Alert tone="error">
          {state.error}{' '}
          <Link href="/account/forgot-password" className={linkClass}>
            Get a new link
          </Link>
        </Alert>
      ) : null}
      <input type="hidden" name="token" value={token} />
      <Field
        label="New password"
        hint={`At least ${CUSTOMER_PASSWORD_MIN} characters. A short phrase works well.`}
        error={state.fieldErrors?.password}
        required
      >
        <PasswordInput name="password" autoComplete="new-password" autoFocus />
      </Field>
      <Button type="submit" size="lg" fullWidth loading={pending} loadingLabel="Saving">
        Save and sign in
      </Button>
    </form>
  );
}
