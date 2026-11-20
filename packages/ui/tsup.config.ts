import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2022',
  external: ['react', 'react-dom'],
  // Interactive primitives use hooks/Radix; mark the bundle as a client boundary for Next.js.
  banner: { js: "'use client';" },
});
