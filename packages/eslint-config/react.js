import globals from 'globals';
import base from './base.js';

/** Baseline for React packages (UI library, apps add Next.js rules on top). */
export default [
  ...base,
  {
    languageOptions: {
      globals: { ...globals.browser },
    },
    rules: {
      // Colours must come from design tokens, never raw hex values in components.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
          message:
            'Use a design token (CSS variable / Tailwind theme colour) instead of a raw hex colour.',
        },
        {
          selector: 'Literal[value=/\\[#[0-9a-fA-F]{3,8}\\]/]',
          message:
            'Arbitrary Tailwind colours (e.g. bg-[#fff]) are not allowed; add a design token instead.',
        },
      ],
    },
  },
];
