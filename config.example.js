// Local-dev override ONLY. Copy to config.js (gitignored, never commit)
// and add <script src="config.js"></script> BEFORE app.js in index.html
// on your own machine. On Vercel this is not used — the backend/config.js
// function (via the api/config.js wrapper) reads SUPABASE_URL /
// SUPABASE_ANON_KEY from Vercel env vars.
// The anon key is publishable by design; NEVER put the service-role key
// here or anywhere in frontend code.
window.__SUPABASE__ = {
  url: 'https://YOUR-PROJECT.supabase.co',
  anonKey: 'YOUR-ANON-KEY'
};
