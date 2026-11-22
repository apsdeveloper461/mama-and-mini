'use client';

import { CUSTOMER_PASSWORD_MIN, type MyProfile } from '@mm/contracts';
import { Alert, Button, Checkbox, Field, Input, PasswordInput, PhoneInputPK, notify } from '@mm/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { changeMyPassword, updateMyProfile } from '../server/account-actions';

export function ProfileForm({ profile }: { profile: MyProfile }) {
  const router = useRouter();
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [marketing, setMarketing] = useState(profile.marketingOptIn);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    startTransition(async () => {
      const result = await updateMyProfile({ name, phone, marketingOptIn: marketing });
      if (result.ok) {
        setErrors({});
        notify.success('Your details are saved');
        router.refresh();
      } else if (result.signedOut) {
        router.push('/account/login?next=/account/profile');
      } else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError ? <Alert tone="error">{formError}</Alert> : null}
      <Field id="profile-name" label="Full name" error={errors.name} required>
        <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </Field>
      <Field
        id="profile-phone"
        label="Mobile number"
        hint="We call or WhatsApp this number to confirm orders."
        error={errors.phone}
        required
      >
        <PhoneInputPK value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <Field
        id="profile-email"
        label="Email"
        hint="To change your email, message us and we will help."
      >
        <Input value={profile.email} readOnly disabled />
      </Field>
      <Checkbox
        checked={marketing}
        onCheckedChange={(checked) => setMarketing(checked === true)}
        label="Send me new arrivals and offers by email"
        description="A few times a month at most. Order updates are always sent."
      />
      <Button type="submit" loading={pending} className="self-start">
        Save details
      </Button>
    </form>
  );
}

export function PasswordForm() {
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    startTransition(async () => {
      const result = await changeMyPassword({ currentPassword: current, newPassword: next });
      if (result.ok) {
        setCurrent('');
        setNext('');
        setErrors({});
        notify.success('Password changed. Your other devices are signed out.');
      } else if (result.signedOut) {
        router.push('/account/login?next=/account/profile');
      } else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError ? <Alert tone="error">{formError}</Alert> : null}
      <Field id="password-current" label="Current password" error={errors.currentPassword} required>
        <PasswordInput
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
        />
      </Field>
      <Field
        id="password-new"
        label="New password"
        hint={`At least ${CUSTOMER_PASSWORD_MIN} characters. A short sentence is easy to remember.`}
        error={errors.newPassword}
        required
      >
        <PasswordInput
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
        />
      </Field>
      <Button type="submit" variant="secondary" loading={pending} className="self-start">
        Change password
      </Button>
    </form>
  );
}
