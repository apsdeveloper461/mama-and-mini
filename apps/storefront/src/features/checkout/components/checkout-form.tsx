'use client';

import {
  checkoutAddressSchema,
  placeOrderRequestSchema,
  type CheckoutQuote,
  type MyAddress,
  type StoreCity,
} from '@mm/contracts';
import {
  Alert,
  Button,
  ConfirmDialog,
  EmailInput,
  Field,
  FormErrorSummary,
  Input,
  PhoneInputPK,
  Select,
  Textarea,
  cn,
} from '@mm/ui';
import { formatPKR } from '@mm/utils';
import { Banknote, Check, ImageOff, PackageCheck, PhoneCall } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition, type FormEvent } from 'react';
import { useCart } from '@/features/cart/components/cart-provider';
import { getQuote, placeOrder } from '../server/actions';
import { CheckoutSteps } from './checkout-steps';
import { PromoField } from './promo-field';

const FORM_ID = 'checkout-form';
const CITY_KEY = 'mm-city';

/** Field paths from the contract, as element ids. */
const idFor = (path: string) => `co-${path.replace(/\./g, '-')}`;

type Prefill = { name: string; email: string; phone: string | null } | null;
type Problem = { code: string; message: string } | null;

/**
 * Single-page cash-on-delivery checkout (docs/PLAN.md §3.3, §5.4 Checkout): contact, address,
 * delivery and payment, then the summary with one "Place order" button. Everything is priced by
 * the API; the total shown is the total sent, and a different total on the server stops the order
 * and asks the shopper to look again. Details survive any failure.
 */
export function CheckoutForm({
  initialQuote,
  cities,
  prefill,
  signedIn,
  savedAddresses = [],
  whatsappBase,
}: {
  initialQuote: CheckoutQuote;
  cities: StoreCity[];
  prefill: Prefill;
  signedIn: boolean;
  /** Signed-in customers' saved addresses the store delivers to, default first. */
  savedAddresses?: MyAddress[];
  whatsappBase: string | null;
}) {
  const router = useRouter();
  const { update } = useCart();
  const [quote, setQuote] = useState(initialQuote);
  const [quoting, startQuoting] = useTransition();
  const [placing, startPlacing] = useTransition();
  const [key] = useState(() => crypto.randomUUID());

  const [name, setName] = useState(prefill?.name ?? '');
  const [phone, setPhone] = useState(prefill?.phone ?? '');
  const [email, setEmail] = useState(prefill?.email ?? '');
  const [region, setRegion] = useState('');
  const [cityId, setCityId] = useState('');
  const [area, setArea] = useState('');
  const [line1, setLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [note, setNote] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<Problem>(null);
  const [newTotal, setNewTotal] = useState<number | null>(null);

  /** Changing a field clears its error: the message has done its job. */
  const edit = (path: string, set: (value: string) => void) => (value: string) => {
    set(value);
    setErrors((current) => {
      if (!(path in current)) return current;
      const next = { ...current };
      delete next[path];
      return next;
    });
  };

  const regions = useMemo(
    () => [...new Set(cities.map((city) => city.region))].sort((a, b) => a.localeCompare(b)),
    [cities],
  );
  const regionCities = cities.filter((city) => city.region === region);

  const [savedId, setSavedId] = useState('');

  /** Fills the recipient and address from a saved address. */
  function applySaved(id: string) {
    setSavedId(id);
    const saved = savedAddresses.find((address) => address.id === id);
    if (!saved) return;
    edit('contact.name', setName)(saved.fullName);
    edit('contact.phone', setPhone)(saved.phone);
    edit('address.area', setArea)(saved.area);
    edit('address.line1', setLine1)(saved.line1);
    edit('address.landmark', setLandmark)(saved.landmark ?? '');
    edit('address.postalCode', setPostalCode)(saved.postalCode ?? '');
    chooseCity(saved.region, saved.cityId);
  }

  // Start from the default saved address, or else the city chosen on a product page.
  useEffect(() => {
    const preferred = savedAddresses[0];
    if (preferred) {
      const timer = window.setTimeout(() => applySaved(preferred.id), 0);
      return () => window.clearTimeout(timer);
    }
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(CITY_KEY);
    } catch {
      return;
    }
    const city = cities.find((candidate) => candidate.id === stored);
    if (!city) return;
    const timer = window.setTimeout(() => chooseCity(city.region, city.id), 0);
    return () => window.clearTimeout(timer);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function chooseCity(nextRegion: string, nextCity: string) {
    setRegion(nextRegion);
    edit('address.cityId', setCityId)(nextCity);
    if (!nextCity) return;
    try {
      window.localStorage.setItem(CITY_KEY, nextCity);
    } catch {
      // Remembered for this visit only.
    }
    startQuoting(async () => {
      const result = await getQuote(nextCity);
      if (result.ok) setQuote(result.quote);
      else setProblem({ code: 'QUOTE', message: result.error });
    });
  }

  const input = (expectedTotalMinor: number) => ({
    contact: { name, phone, email },
    address: { cityId, area, line1, landmark, postalCode },
    note,
    expectedTotalMinor,
  });

  const submit = (expectedTotalMinor = quote.totalMinor) => {
    setProblem(null);
    const parsed = placeOrderRequestSchema.safeParse(input(expectedTotalMinor));
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) found[issue.path.join('.')] ??= issue.message;
      setErrors(found);
      setAttempt((n) => n + 1);
      return;
    }
    setErrors({});
    startPlacing(async () => {
      const result = await placeOrder(input(expectedTotalMinor), key);
      if (result.ok) {
        update({ lines: [], itemCount: 0, subtotalMinor: 0, hasIssues: false });
        router.push(
          `/order/${encodeURIComponent(result.orderNumber)}/confirmation?t=${encodeURIComponent(result.token)}`,
        );
        return;
      }
      if (result.fieldErrors) {
        setErrors(result.fieldErrors);
        setAttempt((n) => n + 1);
      }
      if (result.code.startsWith('PROMO_')) {
        // The code no longer applies to this order: show why next to it, with the new total.
        const fresh = await getQuote(cityId || null);
        if (fresh.ok) setQuote(fresh.quote);
        return;
      }
      if (result.code === 'PRICE_CHANGED') {
        const fresh = await getQuote(cityId || null);
        if (fresh.ok) {
          setQuote(fresh.quote);
          setNewTotal(fresh.quote.totalMinor);
        }
        return;
      }
      if (result.error && result.code !== 'VALIDATION_FAILED') {
        setProblem({ code: result.code, message: result.error });
      }
    });
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  // Which steps are filled in correctly, for the step ticks (the server still checks everything).
  const contactDone = placeOrderRequestSchema.shape.contact.safeParse({
    name,
    phone,
    email,
  }).success;
  const addressDone =
    checkoutAddressSchema.safeParse({ cityId, area, line1, landmark, postalCode }).success &&
    quote.delivery?.available === true;
  const steps = [contactDone, addressDone, contactDone && addressDone];

  const blocking = quote.problems.filter((p) => p.code !== 'SHIPPING_UNAVAILABLE' || cityId);
  const deliveryLine = quote.delivery
    ? quote.delivery.available
      ? quote.delivery.feeMinor === 0
        ? 'Free'
        : formatPKR(quote.delivery.feeMinor ?? 0)
      : 'Not available'
    : 'Choose your city';
  const summary = Object.entries(errors).map(([path, message]) => ({
    fieldId: idFor(path),
    message,
  }));
  const whatsapp = whatsappBase?.startsWith('https://wa.me/')
    ? `${whatsappBase}?text=${encodeURIComponent('Assalam-o-Alaikum! I need help placing my order.')}`
    : whatsappBase;
  const placeLabel = `Place order · ${formatPKR(quote.totalMinor)}`;
  const cantPlace = blocking.length > 0;

  return (
    <>
      <div className="grid gap-8 pb-28 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12 lg:pb-0">
        <form id={FORM_ID} onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
          <CheckoutSteps done={steps} />
          <OrderSummaryMobile quote={quote} deliveryLine={deliveryLine} />
          <FormErrorSummary errors={summary} focusKey={attempt} />

          <Section
            number={1}
            title="Your details"
            done={steps[0]}
            aside={
              signedIn ? null : (
                <Link
                  href="/account/login?next=/checkout"
                  className="text-small text-link underline underline-offset-4"
                >
                  Have an account? Sign in
                </Link>
              )
            }
          >
            <Field
              id={idFor('contact.name')}
              label="Full name"
              error={errors['contact.name']}
              required
            >
              <Input
                value={name}
                onChange={(event) => edit('contact.name', setName)(event.target.value)}
                autoComplete="name"
              />
            </Field>
            <Field
              id={idFor('contact.phone')}
              label="Mobile number"
              hint="We'll call or WhatsApp you on this number to confirm your order."
              error={errors['contact.phone']}
              required
            >
              <PhoneInputPK
                value={phone}
                onChange={(event) => edit('contact.phone', setPhone)(event.target.value)}
              />
            </Field>
            <Field
              id={idFor('contact.email')}
              label="Email"
              hint="For your order updates."
              error={errors['contact.email']}
              required
            >
              <EmailInput
                value={email}
                onChange={(event) => edit('contact.email', setEmail)(event.target.value)}
                onSuggestionAccept={edit('contact.email', setEmail)}
                autoComplete="email"
              />
            </Field>
          </Section>

          <Section number={2} title="Delivery address" done={steps[1]}>
            {savedAddresses.length > 0 ? (
              <Field
                id="co-saved"
                label="Saved addresses"
                hint="Choosing one fills in the details below. You can still change them."
              >
                <Select value={savedId} onChange={(event) => applySaved(event.target.value)}>
                  <option value="">Enter a new address</option>
                  {savedAddresses.map((address) => (
                    <option key={address.id} value={address.id}>
                      {address.label ? `${address.label}: ` : ''}
                      {address.line1}, {address.area}, {address.city}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="co-region" label="Province" required>
                <Select
                  value={region}
                  onChange={(event) => chooseCity(event.target.value, '')}
                  autoComplete="address-level1"
                >
                  <option value="">Choose a province</option>
                  {regions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                id={idFor('address.cityId')}
                label="City"
                error={errors['address.cityId']}
                required
              >
                <Select
                  value={cityId}
                  disabled={!region}
                  onChange={(event) => chooseCity(region, event.target.value)}
                  autoComplete="address-level2"
                >
                  <option value="">{region ? 'Choose a city' : 'Choose a province first'}</option>
                  {regionCities.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              id={idFor('address.area')}
              label="Area or neighbourhood"
              error={errors['address.area']}
              required
            >
              <Input
                value={area}
                onChange={(event) => edit('address.area', setArea)(event.target.value)}
                placeholder="Gulberg III"
                autoComplete="address-level3"
              />
            </Field>
            <Field
              id={idFor('address.line1')}
              label="House and street"
              error={errors['address.line1']}
              required
            >
              <Input
                value={line1}
                onChange={(event) => edit('address.line1', setLine1)(event.target.value)}
                placeholder="House 12, Street 4, Block B"
                autoComplete="street-address"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Field
                id={idFor('address.landmark')}
                label="Nearest landmark"
                optional
                error={errors['address.landmark']}
              >
                <Input
                  value={landmark}
                  onChange={(event) => edit('address.landmark', setLandmark)(event.target.value)}
                  placeholder="Near the mosque"
                />
              </Field>
              <Field
                id={idFor('address.postalCode')}
                label="Postal code"
                optional
                error={errors['address.postalCode']}
              >
                <Input
                  value={postalCode}
                  onChange={(event) =>
                    edit('address.postalCode', setPostalCode)(event.target.value)
                  }
                  inputMode="numeric"
                  autoComplete="postal-code"
                />
              </Field>
            </div>
          </Section>

          <Section number={3} title="Delivery and payment" done={steps[2]}>
            <div className="rounded-lg border border-line-strong bg-surface p-4" aria-live="polite">
              {quoting ? (
                <p className="text-small text-ink-muted">Checking delivery…</p>
              ) : quote.delivery ? (
                quote.delivery.available ? (
                  <p className="text-small text-ink">
                    <span className="font-semibold">
                      Standard delivery to {quote.delivery.cityName}
                    </span>
                    {quote.delivery.etaMinDays !== null
                      ? `: ${quote.delivery.etaMinDays}–${quote.delivery.etaMaxDays} working days`
                      : ''}{' '}
                    · {deliveryLine}
                    {quote.delivery.freeOverMinor && quote.delivery.feeMinor
                      ? ` (free over ${formatPKR(quote.delivery.freeOverMinor)})`
                      : ''}
                  </p>
                ) : (
                  <p className="text-small text-danger">
                    We can&apos;t deliver to {quote.delivery.cityName} yet.
                  </p>
                )
              ) : (
                <p className="text-small text-ink-muted">
                  Choose your city to see the delivery time and fee.
                </p>
              )}
            </div>
            <div className="rounded-lg border-2 border-ink bg-surface p-4">
              <p className="flex items-center gap-2 font-semibold text-ink">
                <Banknote aria-hidden className="size-5 text-success" />
                Cash on delivery
              </p>
              <p className="mt-1 text-small text-ink-muted">
                The only way to pay: no card or account needed.
              </p>
              <ol className="mt-3 flex flex-col gap-2 text-small text-ink">
                <li className="flex gap-2">
                  <PhoneCall aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                  We call or WhatsApp you to confirm your order.
                </li>
                <li className="flex gap-2">
                  <PackageCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                  We pack it with care and send it to your door.
                </li>
                <li className="flex gap-2">
                  <Banknote aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                  Pay in cash when it arrives.
                </li>
              </ol>
            </div>
            <Field id={idFor('note')} label="Note for us" optional error={errors.note}>
              <Textarea
                value={note}
                onChange={(event) => edit('note', setNote)(event.target.value)}
                rows={2}
                placeholder="A good time to call, a gift message…"
              />
            </Field>
          </Section>
        </form>

        <aside aria-labelledby="checkout-summary" className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-lg border border-line bg-surface p-5">
            <h2 id="checkout-summary" className="text-h3 font-semibold text-ink">
              Order summary
            </h2>
            <SummaryLines quote={quote} deliveryLine={deliveryLine} />
            <PromoField
              quote={quote}
              cityId={cityId || null}
              error={errors.promoCode}
              onQuote={(next) => {
                setQuote(next);
                setErrors((current) => {
                  const next = { ...current };
                  delete next.promoCode;
                  return next;
                });
              }}
            />
            <div className="mt-5 hidden lg:block">
              <PlaceButton label={placeLabel} placing={placing} disabled={cantPlace} />
            </div>
            <Problems problems={problem ? [problem, ...blocking] : blocking} whatsapp={whatsapp} />
          </div>
        </aside>
      </div>

      {/* Phones: the total and Place order stay at the bottom of the screen. */}
      <div className="fixed inset-x-0 bottom-0 z-[45] border-t border-line bg-surface/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-e2 backdrop-blur lg:hidden">
        <PlaceButton label={placeLabel} placing={placing} disabled={cantPlace} />
      </div>

      <ConfirmDialog
        open={newTotal !== null}
        onOpenChange={(open) => (open ? undefined : setNewTotal(null))}
        title="Prices have changed"
        description={`Something in your order changed price since you opened checkout. Your new total is ${formatPKR(newTotal ?? 0)}.`}
        confirmLabel={`Place order · ${formatPKR(newTotal ?? 0)}`}
        cancelLabel="Review my order"
        loading={placing}
        onConfirm={() => {
          const total = newTotal ?? quote.totalMinor;
          setNewTotal(null);
          submit(total);
        }}
      />
    </>
  );
}

function Section({
  number,
  title,
  aside,
  done = false,
  children,
}: {
  number: number;
  title: string;
  aside?: React.ReactNode;
  /** Filled in correctly: the number becomes a tick. */
  done?: boolean;
  children: React.ReactNode;
}) {
  const id = `checkout-step-${number}`;
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'scroll-mt-36 rounded-xl border bg-surface p-5 transition-[border-color,box-shadow] duration-300 focus-within:shadow-e1 sm:p-6',
        done ? 'border-success/40' : 'border-line',
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="flex items-center gap-3 text-h3 font-semibold text-ink">
          <span
            aria-hidden
            className={cn(
              'grid size-7 place-items-center rounded-full text-small text-inverse transition-colors duration-300',
              done ? 'bg-success' : 'bg-ink',
            )}
          >
            {done ? <Check className="size-4 animate-pop" strokeWidth={3} /> : number}
          </span>
          {title}
        </h2>
        {aside}
      </div>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

function PlaceButton({
  label,
  placing,
  disabled,
}: {
  label: string;
  placing: boolean;
  disabled: boolean;
}) {
  return (
    <Button
      type="submit"
      form={FORM_ID}
      size="lg"
      fullWidth
      loading={placing}
      loadingLabel="Placing your order…"
      disabled={disabled}
    >
      {placing ? 'Placing your order…' : label}
    </Button>
  );
}

function Problems({
  problems,
  whatsapp,
}: {
  problems: Array<{ code: string; message: string }>;
  whatsapp: string | null;
}) {
  if (problems.length === 0) return null;
  const needsCart = problems.some((p) => ['OUT_OF_STOCK', 'CART_EMPTY'].includes(p.code));
  return (
    <Alert tone="error" className="mt-4">
      <ul className="flex flex-col gap-1">
        {problems.map((p, index) => (
          <li key={`${p.code}-${index}`}>{p.message}</li>
        ))}
      </ul>
      <p className="mt-2 flex flex-wrap gap-3">
        {needsCart ? (
          <Link href="/cart" className="font-semibold underline underline-offset-4">
            Go to your cart
          </Link>
        ) : null}
        {whatsapp ? (
          <a
            href={whatsapp}
            target={whatsapp.startsWith('http') ? '_blank' : undefined}
            rel="noopener noreferrer"
            className="font-semibold underline underline-offset-4"
          >
            Message us on WhatsApp
          </a>
        ) : null}
      </p>
    </Alert>
  );
}

function SummaryLines({ quote, deliveryLine }: { quote: CheckoutQuote; deliveryLine: string }) {
  return (
    <>
      <ul className="mt-4 flex flex-col gap-3">
        {quote.lines.map((line) => (
          <li key={line.variantId} className="flex gap-3">
            {line.imageUrl ? (
              // A small rendition chosen by the API.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={line.imageUrl}
                alt=""
                width={56}
                height={56}
                className="size-14 shrink-0 rounded-md bg-canvas object-cover"
              />
            ) : (
              <span
                aria-hidden
                className="grid size-14 shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle"
              >
                <ImageOff className="size-5" strokeWidth={1.5} />
              </span>
            )}
            <div className="min-w-0 flex-1 text-small">
              <p className="font-medium text-ink">{line.title}</p>
              {line.variantTitle ? <p className="text-ink-muted">{line.variantTitle}</p> : null}
              <p className="text-ink-muted">Qty {Math.min(line.quantity, line.available)}</p>
            </div>
            <span className="text-small font-medium text-ink tabular-nums">
              {formatPKR(line.lineTotalMinor)}
            </span>
          </li>
        ))}
      </ul>
      <dl className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-small">
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Subtotal</dt>
          <dd className="text-ink tabular-nums">{formatPKR(quote.subtotalMinor)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Delivery</dt>
          <dd className={cn('tabular-nums', deliveryLine === 'Free' ? 'text-success' : 'text-ink')}>
            {deliveryLine}
          </dd>
        </div>
        {quote.discountMinor > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">
              Discount{quote.promo ? ` (${quote.promo.code})` : ''}
            </dt>
            <dd className="text-success tabular-nums">−{formatPKR(quote.discountMinor)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t border-line pt-2 text-body font-semibold">
          <dt className="text-ink">Total</dt>
          <dd className="text-ink tabular-nums">{formatPKR(quote.totalMinor)}</dd>
        </div>
      </dl>
    </>
  );
}

/** Phones: the summary folds away above the form so the first thing is the form itself. */
function OrderSummaryMobile({
  quote,
  deliveryLine,
}: {
  quote: CheckoutQuote;
  deliveryLine: string;
}) {
  return (
    <details className="rounded-lg border border-line bg-surface p-4 lg:hidden">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-medium text-ink">
        <span>
          Show order summary ({quote.itemCount} {quote.itemCount === 1 ? 'item' : 'items'})
        </span>
        <span className="tabular-nums">{formatPKR(quote.totalMinor)}</span>
      </summary>
      <SummaryLines quote={quote} deliveryLine={deliveryLine} />
    </details>
  );
}
