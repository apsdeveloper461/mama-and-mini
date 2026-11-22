'use client';

import type { StoreProductDetail, StoreVariant } from '@mm/contracts';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { initialSelection, selectedVariant, type Selection } from '../variant-selection';

type ProductSelection = {
  product: StoreProductDetail;
  selection: Selection;
  choose: (option: string, value: string) => void;
  variant: StoreVariant | null;
};

const ProductContext = createContext<ProductSelection | null>(null);

/** Shares the shopper's size/colour choice between the buy box and the gallery. */
export function ProductProvider({
  product,
  children,
}: {
  product: StoreProductDetail;
  children: ReactNode;
}) {
  const [selection, setSelection] = useState(() =>
    initialSelection(product.options, product.variants),
  );
  const value = useMemo<ProductSelection>(
    () => ({
      product,
      selection,
      choose: (option, chosen) => setSelection((current) => ({ ...current, [option]: chosen })),
      variant: selectedVariant(product.options, product.variants, selection),
    }),
    [product, selection],
  );
  return <ProductContext.Provider value={value}>{children}</ProductContext.Provider>;
}

export function useProductSelection(): ProductSelection {
  const context = useContext(ProductContext);
  if (!context) throw new Error('useProductSelection must be used inside <ProductProvider>');
  return context;
}
