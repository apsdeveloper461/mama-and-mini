'use client';

import type { StoreSuggestions } from '@mm/contracts';
import { Button, cn } from '@mm/ui';
import { formatPKR } from '@mm/utils';
import { ImageOff, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { suggestSearch } from '../server/actions';

type Option = { key: string; href: string; label: string };

const MIN_CHARS = 2;
const DEBOUNCE_MS = 200;

/**
 * Product search with type-ahead (docs/PLAN.md §5.4 Header): a few matching products and categories
 * as you type, then "Search for …". Follows the ARIA combobox pattern: arrow keys move through the
 * suggestions, Enter opens one (or searches), Escape closes them. Works as a plain form without JS.
 */
export function SearchBox({
  id,
  defaultValue = '',
  placeholder = 'Search toys, baby care, kitchen helpers…',
  autoFocus = false,
  withButton = false,
  className,
  inputClassName,
}: {
  id: string;
  defaultValue?: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** A visible Search button next to the box (search page). */
  withButton?: boolean;
  className?: string;
  inputClassName?: string;
}) {
  const router = useRouter();
  const listId = `${useId().replace(/:/g, '')}-suggestions`;
  const rootRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [suggestions, setSuggestions] = useState<StoreSuggestions | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const query = value.trim();

  useEffect(() => {
    if (query.length < MIN_CHARS) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void suggestSearch(query).then((result) => {
        if (!current) return;
        setSuggestions(result);
        setActive(-1);
      });
    }, DEBOUNCE_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const shown = query.length >= MIN_CHARS ? suggestions : null;
  const options: Option[] = [
    ...(shown?.products ?? []).map((product) => ({
      key: `p:${product.slug}`,
      href: `/p/${product.slug}`,
      label: product.title,
    })),
    ...(shown?.categories ?? []).map((category) => ({
      key: `c:${category.path}`,
      href: `/c/${category.path}`,
      label: category.name,
    })),
    ...(query.length >= MIN_CHARS
      ? [{ key: 'search', href: `/search?${new URLSearchParams({ q: query })}`, label: query }]
      : []),
  ];
  const expanded = open && options.length > 0;
  const optionId = (index: number) => `${listId}-${index}`;

  const choose = (option: Option) => {
    setOpen(false);
    router.push(option.href);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (options.length === 0) return;
      event.preventDefault();
      setOpen(true);
      // -1 is the text box itself; the highlight wraps around through it.
      setActive((current) =>
        event.key === 'ArrowDown'
          ? current + 1 >= options.length
            ? -1
            : current + 1
          : current - 1 < -1
            ? options.length - 1
            : current - 1,
      );
    } else if (event.key === 'Escape') {
      if (expanded) {
        event.preventDefault();
        setOpen(false);
        setActive(-1);
      }
    } else if (event.key === 'Enter' && expanded && active >= 0 && active < options.length) {
      event.preventDefault();
      choose(options[active]!);
    }
  };

  const highlighted = active >= 0 && active < options.length ? active : -1;
  const productCount = shown?.products.length ?? 0;
  const categoryCount = shown?.categories.length ?? 0;

  return (
    <form
      ref={rootRef}
      action="/search"
      role="search"
      className={cn('relative flex gap-2', className)}
      onSubmit={(event) => {
        if (!query) event.preventDefault();
        setOpen(false);
      }}
    >
      <label htmlFor={id} className="sr-only">
        Search products
      </label>
      <div className="relative min-w-0 flex-1">
        <input
          id={id}
          name="q"
          type="search"
          value={value}
          maxLength={100}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && highlighted >= 0 ? optionId(highlighted) : undefined}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className={cn(
            'h-12 w-full rounded-full border-[1.5px] border-line-input bg-surface pl-12 text-body text-ink placeholder:text-ink-muted transition-colors hover:border-ink focus:border-action focus:outline-none',
            withButton ? 'pr-4' : 'pr-14',
            inputClassName,
          )}
        />
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-muted"
        />
        {withButton ? null : (
          <button
            type="submit"
            aria-label="Search"
            className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-action text-action-ink transition-colors hover:bg-action-hover"
          >
            <Search aria-hidden className="size-4" />
          </button>
        )}
      </div>
      {withButton ? (
        <Button type="submit" size="lg" leadingIcon={<Search />}>
          Search
        </Button>
      ) : null}

      <div
        id={listId}
        role="listbox"
        aria-label="Search suggestions"
        hidden={!expanded}
        className="absolute inset-x-0 top-[calc(100%+0.5rem)] z-50 max-h-[70dvh] overflow-y-auto rounded-lg border border-line bg-surface py-2 shadow-e3"
      >
        {shown && shown.products.length > 0 ? (
          <div role="group" aria-labelledby={`${listId}-products`}>
            <p
              id={`${listId}-products`}
              className="px-4 pt-1 pb-2 text-meta font-semibold tracking-wide text-ink-muted uppercase"
            >
              Products
            </p>
            {shown.products.map((product, position) => {
              return (
                <div
                  key={product.slug}
                  id={optionId(position)}
                  role="option"
                  aria-selected={highlighted === position}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => choose(options[position]!)}
                  className={cn(
                    'flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2',
                    highlighted === position ? 'bg-surface-muted' : 'hover:bg-surface-muted',
                  )}
                >
                  {product.imageUrl ? (
                    // A small rendition chosen by the API.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.imageUrl}
                      alt=""
                      width={40}
                      height={40}
                      className="size-10 shrink-0 rounded-md bg-canvas object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="grid size-10 shrink-0 place-items-center rounded-md bg-surface-muted text-ink-subtle"
                    >
                      <ImageOff className="size-4" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-small text-ink">
                    {product.title}
                  </span>
                  <span className="shrink-0 text-small font-semibold text-ink tabular-nums">
                    {formatPKR(product.priceMinor)}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}

        {shown && shown.categories.length > 0 ? (
          <div role="group" aria-labelledby={`${listId}-categories`}>
            <p
              id={`${listId}-categories`}
              className="px-4 pt-3 pb-2 text-meta font-semibold tracking-wide text-ink-muted uppercase"
            >
              Categories
            </p>
            {shown.categories.map((category, offset) => {
              const position = productCount + offset;
              return (
                <div
                  key={category.path}
                  id={optionId(position)}
                  role="option"
                  aria-selected={highlighted === position}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => choose(options[position]!)}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center px-4 text-small text-ink',
                    highlighted === position ? 'bg-surface-muted' : 'hover:bg-surface-muted',
                  )}
                >
                  {category.name}
                </div>
              );
            })}
          </div>
        ) : null}

        {query.length >= MIN_CHARS
          ? (() => {
              const position = productCount + categoryCount;
              return (
                <div
                  id={optionId(position)}
                  role="option"
                  aria-selected={highlighted === position}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => choose(options[position]!)}
                  className={cn(
                    'mt-1 flex min-h-11 cursor-pointer items-center gap-2 border-t border-line px-4 pt-1 text-small font-semibold text-link',
                    highlighted === position ? 'bg-surface-muted' : 'hover:bg-surface-muted',
                  )}
                >
                  <Search aria-hidden className="size-4" />
                  Search for “{query}”
                </div>
              );
            })()
          : null}
      </div>
    </form>
  );
}
