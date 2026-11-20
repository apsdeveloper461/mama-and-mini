import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** tailwind-merge taught about our token names so `text-small` (size) and `text-ink` (colour) don't clash. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['display', 'h1', 'h2', 'h3', 'body', 'small', 'meta', 'caption', 'price', 'price-lg'],
      shadow: ['e1', 'e2', 'e3'],
      radius: ['sm', 'md', 'lg', 'xl'],
      font: ['display', 'kids', 'sans'],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
