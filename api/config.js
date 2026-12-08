// /api/config.js — thin wrapper only. Vercel only picks up serverless
// functions from api/ at the repo root, so this file re-exports the real
// handler, which lives in backend/config.js. Keep the real code there.
export { default } from '../backend/config.js';
