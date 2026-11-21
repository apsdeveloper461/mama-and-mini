import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import {
  Button,
  Checkbox,
  EmailInput,
  Field,
  FormErrorSummary,
  Input,
  OtpInput,
  PasswordInput,
  PhoneInputPK,
  QuantityStepper,
  RadioGroup,
  Select,
  Switch,
  Textarea,
} from '../index';

const meta: Meta = { title: 'Forms/Controls' };
export default meta;

export const TextFields: StoryObj = {
  render: () => (
    <div className="grid max-w-md gap-5">
      <Field label="Full name" required>
        <Input autoComplete="name" />
      </Field>
      <Field
        label="Nearest landmark"
        optional
        hint="Helps the rider find you, e.g. near Imtiaz Store"
      >
        <Input />
      </Field>
      <Field label="House / street" required error="Please add your house number and street">
        <Input defaultValue="Block C" />
      </Field>
      <Field label="Disabled">
        <Input disabled defaultValue="Pakistan" />
      </Field>
      <Field label="Order note" optional>
        <Textarea placeholder="Anything we should know?" />
      </Field>
      <Field label="Province" required>
        <Select defaultValue="">
          <option value="" disabled>
            Choose a province
          </option>
          <option>Punjab</option>
          <option>Sindh</option>
          <option>Khyber Pakhtunkhwa</option>
        </Select>
      </Field>
      <Field label="Compact (admin)">
        <Input density="compact" placeholder="Search orders" />
      </Field>
    </div>
  ),
};

export const PakistanSpecific: StoryObj = {
  render: function Render() {
    const [phone, setPhone] = useState<string | null>(null);
    const [email, setEmail] = useState('ayesha@gmial.com');
    const [qty, setQty] = useState(1);
    return (
      <div className="grid max-w-md gap-5">
        <Field
          label="Mobile number"
          required
          hint={phone ? `Saved as ${phone}` : 'We call to confirm COD orders'}
        >
          <PhoneInputPK onValueChange={(value) => setPhone(value)} />
        </Field>
        <Field label="Email" required hint="Order updates are sent here">
          <EmailInput
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onSuggestionAccept={setEmail}
          />
        </Field>
        <Field label="Password" required hint="At least 8 characters. A short phrase works well.">
          <PasswordInput autoComplete="new-password" />
        </Field>
        <Field label="Verification code" hint="Enter the 6-digit code we emailed you">
          <OtpInput />
        </Field>
        <div>
          <p className="mb-2 text-small font-medium text-ink">Quantity</p>
          <QuantityStepper value={qty} onChange={setQty} max={3} />
        </div>
      </div>
    );
  },
};

export const Choices: StoryObj = {
  render: () => (
    <div className="grid max-w-md gap-6">
      <Checkbox label="Save this address for next time" />
      <Checkbox
        label="Email me about new arrivals"
        description="No spam — at most one email a week."
      />
      <Switch
        label="Email customer on status change"
        description="Recommended for every status"
        defaultChecked
      />
      <RadioGroup
        appearance="card"
        defaultValue="cod"
        aria-label="Payment method"
        options={[
          {
            value: 'cod',
            label: 'Cash on Delivery',
            description: 'Pay in cash when your parcel arrives.',
          },
          { value: 'card', label: 'Card payment', description: 'Coming soon', disabled: true },
        ]}
      />
    </div>
  ),
};

export const ErrorSummary: StoryObj = {
  render: () => (
    <div className="grid max-w-md gap-5">
      <FormErrorSummary
        errors={[
          { fieldId: 'story-phone', message: 'Enter a Pakistani mobile number, e.g. 0300 1234567' },
          { fieldId: 'story-city', message: 'Choose your city' },
        ]}
      />
      <Field
        id="story-phone"
        label="Mobile number"
        required
        error="Enter a Pakistani mobile number"
      >
        <PhoneInputPK />
      </Field>
      <Field id="story-city" label="City" required error="Choose your city">
        <Select defaultValue="">
          <option value="">Choose a city</option>
          <option>Lahore</option>
        </Select>
      </Field>
      <Button size="lg" fullWidth>
        Place order · Rs 3,450
      </Button>
    </div>
  ),
};
