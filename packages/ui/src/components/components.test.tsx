import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  Alert,
  Button,
  Field,
  FormErrorSummary,
  Input,
  PasswordInput,
  PhoneInputPK,
  Price,
  QuantityStepper,
  Rating,
  paginationRange,
} from '../index';

describe('Button', () => {
  it('defaults to type="button" so it never submits forms by accident', () => {
    render(<Button>Add to cart</Button>);
    expect(screen.getByRole('button', { name: 'Add to cart' })).toHaveAttribute('type', 'button');
  });

  it('blocks repeat clicks while loading and keeps its label', async () => {
    const onClick = vi.fn();
    render(
      <Button loading loadingLabel="Placing your order…" onClick={onClick}>
        Place order
      </Button>,
    );
    const button = screen.getByRole('button', { name: /Place order/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Field', () => {
  it('wires label, hint and error to the control', () => {
    render(
      <Field label="Email" hint="We send order updates here" error="Enter a valid email" required>
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).toHaveAccessibleDescription('We send order updates here Enter a valid email');
  });
});

describe('PhoneInputPK', () => {
  it('reports the E.164 number and tidies the display on blur', async () => {
    const onValueChange = vi.fn();
    render(
      <Field label="Mobile number">
        <PhoneInputPK onValueChange={onValueChange} />
      </Field>,
    );
    const input = screen.getByLabelText('Mobile number');
    await userEvent.type(input, '03001234567');
    expect(onValueChange).toHaveBeenLastCalledWith('+923001234567', '03001234567');
    await userEvent.tab();
    expect(input).toHaveValue('0300 1234567');
  });
});

describe('PasswordInput', () => {
  it('stays labelled by its field and toggles visibility', async () => {
    render(
      <Field label="Password">
        <PasswordInput autoComplete="current-password" />
      </Field>,
    );
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument();
  });
});

describe('Alert', () => {
  it('announces errors assertively and other messages politely', () => {
    render(
      <>
        <Alert tone="error">Wrong password</Alert>
        <Alert tone="success">Saved</Alert>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Wrong password');
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });
});

describe('QuantityStepper', () => {
  function Harness({ max }: { max: number }) {
    const [value, setValue] = useState(1);
    return <QuantityStepper value={value} onChange={setValue} max={max} />;
  }

  it('clamps to the available stock', async () => {
    render(<Harness max={2} />);
    const increase = screen.getByRole('button', { name: 'Increase quantity' });
    await userEvent.click(increase);
    expect(screen.getByRole('spinbutton', { name: 'Quantity' })).toHaveValue(2);
    expect(increase).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Decrease quantity' })).toBeEnabled();
  });
});

describe('FormErrorSummary', () => {
  it('receives focus and links to each field', () => {
    render(
      <FormErrorSummary
        errors={[
          { fieldId: 'phone', message: 'Enter a Pakistani mobile number' },
          { fieldId: 'city', message: 'Choose your city' },
        ]}
      />,
    );
    const summary = screen.getByRole('alert');
    expect(summary).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Choose your city' })).toHaveAttribute('href', '#city');
  });

  it('keeps focus where the person is typing, and refocuses only on a new attempt', () => {
    const errors = () => [{ fieldId: 'name', message: 'Enter your name' }];
    const { rerender } = render(
      <>
        <input aria-label="Name" id="name" />
        <FormErrorSummary errors={errors()} focusKey={1} />
      </>,
    );
    const input = screen.getByLabelText('Name');
    input.focus();
    // A re-render (new array, same attempt) must not steal focus from the field.
    rerender(
      <>
        <input aria-label="Name" id="name" />
        <FormErrorSummary errors={errors()} focusKey={1} />
      </>,
    );
    expect(input).toHaveFocus();
    rerender(
      <>
        <input aria-label="Name" id="name" />
        <FormErrorSummary errors={errors()} focusKey={2} />
      </>,
    );
    expect(screen.getByRole('alert')).toHaveFocus();
  });

  it('renders nothing without errors', () => {
    const { container } = render(<FormErrorSummary errors={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Price', () => {
  it('shows sale and original prices with screen-reader context', () => {
    render(<Price amountMinor={120_000} compareAtMinor={150_000} showSaving />);
    expect(screen.getByText('Rs 1,200')).toBeInTheDocument();
    expect(screen.getByText('Rs 1,500')).toBeInTheDocument();
    expect(screen.getByText('Sale price', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('You save Rs 300 (20%)')).toBeInTheDocument();
  });

  it('shows a single price when not on sale', () => {
    render(<Price amountMinor={99_900} compareAtMinor={99_900} />);
    expect(screen.getByText('Rs 999')).toBeInTheDocument();
    expect(screen.queryByText('Original price', { exact: false })).not.toBeInTheDocument();
  });
});

describe('Rating', () => {
  it('announces the numeric rating', () => {
    render(<Rating value={4.6} count={128} />);
    expect(screen.getByText('Rated 4.6 out of 5 from 128 reviews')).toBeInTheDocument();
  });
});

describe('paginationRange', () => {
  it('collapses long ranges', () => {
    expect(paginationRange(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(paginationRange(6, 20)).toEqual([1, 'ellipsis', 5, 6, 7, 'ellipsis', 20]);
    expect(paginationRange(2, 20)).toEqual([1, 2, 3, 'ellipsis', 20]);
  });
});
