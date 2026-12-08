// /api/config.js — Vercel Serverless Function (runs on Vercel only).
// The site is static with no build step, so Vercel env vars cannot be
// injected into index.html. This tiny function is the bridge: it reads
// SUPABASE_URL and SUPABASE_ANON_KEY from the Vercel project settings
// (never from git) and hands them to the browser at run time.
// The anon key is publishable by design (Supabase docs) — it is NOT a
// secret like the service-role key. NEVER add a service-role key here.
// If the vars are not set, it returns {} and the site keeps working in
// localStorage-only mode (data on this device only).
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const url = process.env.SUPABASE_URL || '';
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  if (!url || !anonKey) { res.status(200).json({}); return; }
  res.status(200).json({ url, anonKey });
}
