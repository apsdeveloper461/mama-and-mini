import base from '@mm/eslint-config/base';

export default [
  ...base,
  {
    ignores: ['api/**', 'openapi/**'],
  },
  {
    rules: {
      // NestJS injects constructor parameter types; type-only imports would break DI metadata.
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
];
