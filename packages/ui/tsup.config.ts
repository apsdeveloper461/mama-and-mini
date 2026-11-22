import { defineConfig, type Options } from 'tsup';

const shared: Options = {
  format: ['esm'],
  dts: true,
  sourcemap: true,
  target: 'es2022',
  external: ['react', 'react-dom'],
};

export default defineConfig([
  {
    ...shared,
    // Interactive primitives use hooks/Radix; the whole client entry is a client boundary for Next.js.
    entry: { index: 'src/index.ts' },
    clean: true,
    banner: { js: "'use client';" },
  },
  {
    ...shared,
    // Server-safe helpers and hook-free components (no banner).
    entry: { server: 'src/server.ts' },
    clean: false,
  },
]);
