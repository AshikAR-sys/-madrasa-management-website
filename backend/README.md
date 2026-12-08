# Backend

The backend is one tiny Vercel Serverless Function — there is no app server
and no build step. The site itself is static (see `../frontend/`).

- **`config.js`** — reads `SUPABASE_URL` and `SUPABASE_ANON_KEY` from the
  Vercel project settings at run time and hands them to the browser as JSON
  at `/api/config.js`. Vercel only picks up serverless functions from `api/`
  at the repo root, so `../api/config.js` is a thin wrapper that re-exports
  this file. The real code lives here.
- **Env vars** (set in Vercel → Settings → Environment Variables,
  Production): `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
- **Never commit keys.** The anon key is publishable by design (Supabase
  docs) — it is NOT a secret like the service-role key. **NEVER** add a
  service-role key here. If the env vars are not set, the function returns
  `{}` and the site keeps working in localStorage-only mode (data on that
  device only).
