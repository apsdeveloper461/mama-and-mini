import react from '@mm/eslint-config/react';

export default [
  ...react,
  {
    ignores: ['storybook-static/**'],
  },
];
