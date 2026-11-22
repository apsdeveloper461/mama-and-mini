// Vercel Function entry: every request is rewritten here (see vercel.json) and handed to the
// NestJS application compiled into dist/ by `pnpm build`.
module.exports = require('../dist/serverless.js').default;
