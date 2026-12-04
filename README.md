# Noor Madrasa — Madrasa Management Website

Full management website for Noor Madrasa (Nilofar Mustaq, @_nilofar.mustaq_ — Tajweed teaching in Tamil).
Glass UI, deep teal + terracotta, readable in light and dark mode, responsive on mobile.

## What is in this repo

- `index.html` — public pages + portal shell (hash routing, separate pages)
- `styles.css` — glass UI, deep teal `#0F4C46` + terracotta `#B96A3B` on warm porcelain
- `app.js` — all logic, no framework, no API keys, no secrets, no hardcoded PIN
- `public/favicon.svg`
- `supabase/schema.sql` — PostgreSQL schema for the Supabase upgrade
- `vercel.json` — security headers, clean URLs
- `.env.example` — placeholders only

## Public pages (separate)

Home · Reviews · Admission · Instagram · Tutors · About · Privacy Policy · Terms of Service · Refund Policy — plus a page-not-found fallback.

## Roles

| Role | Login | Sees |
|---|---|---|
| **Admin** | Name `Nilofar` + PIN | Everything: Dashboard, Students, Attendance, Timetable, Tutors, Homework & Fees, Progress, Reviews, Enquiries, Instagram, Madrasa Info |
| **Tutor** | Name + PIN (set on this device) | Only their own class's students, timetable, homework and progress |
| **Student** | Name + PIN given by admin | Only their own portal: My Homework to-do, My Progress, My Fees, class timetable |
| **Parent** | Parent phone + Parent PIN given by admin | Only their children (same phone number): attendance, progress, homework, fees — read-only, no class join links |

## Features

- **Dashboard** — student/tutor counts, present today, new enquiries, needs-attention strip
- **Students** — add/edit/delete, search, parent name + WhatsApp number, admin-only Set/Change Student PIN and Parent PIN (stored only as SHA-256 hashes, never shown again)
- **Attendance** — Present / Late / Absent per date, Mark-all-present, history
- **Timetable** — weekly slots, capacity + seats-left / “Class full”, meeting link (https only) shown **only** in the enrolled student's own portal, never on public pages
- **Tutors** — list with qualifications, admin add/delete
- **Homework & Fees** — admin assigns homework per student and fee reminders (₹, month, due date); green WhatsApp button opens `wa.me` to the parent number with the message pre-filled (one tap to send); homework done / fees paid; overdue highlighted
- **Homework completion board** — student marks homework done in their portal To-Do; admin/tutor see ✅ Completed (who, when, by student or staff) vs ⏳ Not yet completed, scoped by class for tutors
- **Progress Tracker** — Tajweed, Hifz / Surah Memorization, Quran Reading, Arabic, Akhlaq & Duas — levels 1–5 with note + date, per-student latest level and history
- **Reviews** — 4 verified Instagram reviews, each on its own card with star rating. Paraphrased summaries from the reel by @_nilofar.mustaq_ (29 Jan 2026): aakilafazil ×2 (parent), thansheelatariq_ (student), afi___yah (student). Full wording is on Instagram; **no screenshots are claimed in this repo**.
- **Enquiries / Admission** — guardian consent is required, duplicate open enquiries from the same phone (normalised, +91/spaces ignored) are blocked with a friendly message; admin follows up with New / Contacted / Joined / Closed + one-tap WhatsApp
- **Instagram** — links to @_nilofar.mustaq_ (5,030 followers, 179 posts, verified 3 Dec 2026). Bio: “Learn Quran, Tajweed & Tilawah. BSc Mathematics, MSc, MBA (UK).” Class: Tajweed with Tilawah Correction, Jan–Feb 2-month group class, fee ₹400.
- **Login security** — 5 wrong attempts = 5-minute lockout; admin login is server-style checked in-app and is Nilofar-only; stale sessions are dropped.

## What is NOT in this repo (on purpose)

- **No contact details invented.** No WhatsApp number, email or phone for the madrasa was verified. Add them in the app (Admin → Madrasa Info) — they then show in the footer / About / Admission. Do not invent them.
- **No tutor/student names invented.** The lists start empty; the admin adds the real 8 tutors and ~50 students.
- **No PIN is hardcoded.** See “Admin PIN setup” below.
- **No automatic WhatsApp/email sending.** WhatsApp is one-tap `wa.me` links. Fully automatic background WhatsApp needs a WhatsApp Business API / Twilio account (not connected); automatic email needs a provider (Gmail is connected in Muse, but this static build has no server to send from — use Supabase Edge Functions or a Vercel Serverless Function when you upgrade).

## Run locally

```bash
npm run dev    # serves on http://localhost:5173
# or: python3 -m http.server 5173
npm test       # node --check app.js
```

Data is stored in the browser (`localStorage`, key `noor_madrasa_db_v1`). Clearing site data clears it — that is the standalone demo behaviour. For real use, move to Supabase (below).

## Admin PIN setup

1. Choose a 4–6 digit PIN. Do **not** put it in git, chat, or code.
2. Generate its SHA-256 hash:
   ```bash
   printf '<your-pin>' | shasum -a 256
   ```
3. Option A — first run in the app: log in as Admin / Nilofar with your chosen PIN once; the app stores only the hash in that browser.
4. Option B — Vercel: set `ADMIN_PIN_HASH` to that hash in Vercel Dashboard → Project → Settings → Environment Variables, then redeploy. The static build reads it at build time (see `.env.example`).

If you lose the PIN, clear the site data for that browser and set it again on first login (admin only).

## Deploy to Vercel (public website)

1. Push this folder to GitHub: `AshikAR-sys/madrasa-management-website`, branch `main`.
   ```bash
   git init && git add . && git commit -m "Noor Madrasa — deployable build"
   git branch -M main
   git remote add origin https://github.com/AshikAR-sys/madrasa-management-website.git
   git push -u origin main
   ```
   (If the repo was just created empty on github.com, the push above works. Do not push `.env` — it is gitignored.)
2. In Vercel: **Add New → Project → Import** the repo. Framework: **Other**. Build command: leave empty (static). Output directory: `.` (root).
3. Environment variables (optional for now): `ADMIN_PIN_HASH` — see above. Leave Supabase vars empty until you upgrade.
4. Deploy. Vercel gives you a `https://…vercel.app` link. Add a custom domain in Vercel → Settings → Domains when you have one; Vercel issues HTTPS automatically.
5. Test: open the public link, check Home / Reviews / Admission / Login, log in as Admin, add one test student, set a PIN, log out, log in as that student.

## Supabase upgrade path (when you are ready)

1. Create a Supabase project. Run `supabase/schema.sql` in SQL Editor.
2. Enable Row Level Security on every table and add policies: students read only their own row, tutors only their class, parents only their children, admins manage all. Never expose the service-role key in frontend code.
3. Replace the `loadDB` / `saveDB` localStorage layer in `app.js` with Supabase JS client calls using `SUPABASE_URL` + `SUPABASE_ANON_KEY` (set those in Vercel env vars).
4. Add a server-side function (Supabase Edge Function / Vercel Function) for admin email + WhatsApp Business API sending — that is where secrets live, never in the browser.

## Manual test checklist

- [ ] Home, Reviews, Admission, Instagram, Tutors, About, Privacy, Terms, Refund all load, no console errors, mobile bottom nav works
- [ ] Admission without guardian consent is rejected; same phone twice is blocked
- [ ] Admin login: wrong name/PIN rejected; correct Nilofar + PIN opens Dashboard; 5 wrong tries locks for 5 minutes
- [ ] Add a student → set student PIN → log out → log in as that student with name + PIN → only their portal shows
- [ ] Parent login with parent phone + Parent PIN shows only their children, no join links
- [ ] Tutor login shows only their class's students
- [ ] Attendance: mark Present, reload — it persists
- [ ] Homework: admin assigns → student marks “I Finished This” → Completion Board shows them under Completed
- [ ] Fees: create reminder → WhatsApp button opens wa.me to the parent number with the message pre-filled
- [ ] Timetable: meeting link is NOT visible on public pages, only in the enrolled student's portal
- [ ] Progress: add a Tajweed level → student sees it in My Progress

## Still needs the owner

- Real madrasa WhatsApp number, email and phone (add in Madrasa Info)
- Real tutor names + qualifications and the ~50 student names
- Custom domain (if you want one instead of the Vercel link)
- Supabase project + keys, if you want shared data across all 8 tutors' phones (localStorage is per-device only)
- WhatsApp Business API / Twilio account, if you want fully automatic background WhatsApp sending
- Admin PIN — set it yourself, do not share it
