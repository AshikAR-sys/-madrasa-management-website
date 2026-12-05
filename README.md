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

Data is cached in the browser (`localStorage`, key `noor_madrasa_db_v1`) so the site renders instantly and works offline. When Supabase is configured (see below), that cache syncs to the shared cloud database — enquiries, students, attendance, homework, fees, progress, tutors and reviews are then the same on every device. Clearing site data clears only the local cache; the cloud copy stays.

## Admin PIN setup

1. Choose a 4–6 digit PIN. Do **not** put it in git, chat, or code.
2. First run in the app: log in as Admin / Nilofar with your chosen PIN once.
   - **With Supabase live:** that first login stores only the SHA-256 hash in the
     shared database (settings table, key `admin_pin_hash`). The same PIN then
     works on every device, and a fresh device **cannot** set its own admin PIN
     — it must log in with the PIN you set. To change it later, use Admin →
     Madrasa Info → “Change admin PIN” (the current PIN is required).
   - **Without Supabase:** the hash is stored only in that browser (localStorage
     key `noor_admin_hash`), so the PIN must be set again on each device — and
     on a fresh device anyone could set one. Connect Supabase for the shared lock.
3. There is no build step, so no environment variable is read — `ADMIN_PIN_HASH`
   does nothing in this static build and must be left empty (see `.env.example`).

If you lose the PIN, delete the `admin_pin_hash` row in Supabase → Table Editor →
settings (or clear the site data for that browser when Supabase is not connected)
and set it again on first login (admin only). Deleting the row lets the next
first login set a new PIN — so only do this yourself, never share the dashboard.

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
3. Environment variables: none needed for the standalone build. For shared cross-device data, set `SUPABASE_URL` + `SUPABASE_ANON_KEY` (see “Supabase” below) and redeploy.
4. Deploy. Vercel gives you a `https://…vercel.app` link. Add a custom domain in Vercel → Settings → Domains when you have one; Vercel issues HTTPS automatically.
5. Test: open the public link, check Home / Reviews / Admission / Login, log in as Admin, add one test student, set a PIN, log out, log in as that student.

## Supabase — shared data across all devices (setup)

This is what makes an enquiry sent from any phone show up in the admin
portal. The site has no build step, so the keys are **not** baked into
the files: at run time the app calls `/api/config.js` (a Vercel
Serverless Function in this repo) which reads `SUPABASE_URL` and
`SUPABASE_ANON_KEY` from Vercel env vars. Without those vars the site
keeps working exactly as before, on localStorage only (data on one
device). The footer shows “✓ Synced — shared across devices” when
Supabase is live, or “Data on this device only” when it is not.

Exact steps:

1. **Create a Supabase project** (free tier is enough): https://supabase.com
   → New project → pick a name, a database password (save it), a region
   close to India (e.g. Mumbai / Singapore) → Create.
2. **Run the schema:** Supabase Dashboard → SQL Editor → New query →
   paste the whole `supabase/schema.sql` → Run. It creates all tables
   and enables Row Level Security (see the honest note below).
3. **Copy the keys:** Dashboard → Settings → API → copy the **Project
   URL** and the **anon / public key** (NOT the service-role key).
4. **Set Vercel env vars:** Vercel → project `noor-madrasa` → Settings →
   Environment Variables → add `SUPABASE_URL` = the Project URL and
   `SUPABASE_ANON_KEY` = the anon key, for **Production** → Save.
5. **Redeploy:** Vercel → Deployments → ⋯ on the latest deployment →
   Redeploy (env vars only apply to new deployments).
6. **Verify cross-device sync** (do this before telling parents):
   - Phone A (any browser): open the site → Admission → submit a test
     enquiry with your own number.
   - Phone B (admin's phone): open the site → Portal Login → Admin →
     Enquiries — the test enquiry must be there within ~60 seconds
     (the site re-pulls every minute; reload the page to see it at once).
   - Delete the test enquiry from the admin portal, then check Phone A
     again — it must be gone there too.
   - Footer must say “✓ Synced — shared across devices” on both phones.
7. **First-sync rule:** the FIRST device to open the site after Supabase
   is connected uploads its local data to the cloud (seeds: student
   ashik, enquiry rasool, the 4 reviews). Open the site first on the
   device that has the most complete data. After that, the cloud wins:
   a delete made on one device propagates to the others on their next
   pull. Two devices editing the same record at the same moment: the
   last save wins.

### Supabase security — read this honestly

Row Level Security is ON, but the site has **no Supabase Auth login** —
it uses its own PIN logins, and the portal talks to Supabase with the
same anonymous key as the public pages. So anyone who reads the anon
key out of the site's JavaScript can read and write every row through
the Supabase API directly. That includes the student/parent PIN hashes
(SHA-256 of a 4–6 digit PIN — brute-forceable offline by a determined
person) **and the admin PIN hash** (settings row `admin_pin_hash` — also
SHA-256 of a 4–6 digit PIN, so the same brute-force warning applies,
and someone with the anon key could overwrite that row directly and
lock the admin out). Inside the app, only Nilofar can log in as admin
and only she can change the PIN (current PIN required) — but the app
cannot stop a direct API write with the anon key. Do not tell anyone
the data is “fully secure”. Real admin-only protection is a future
upgrade: Supabase Auth (admin signs in with email) + policies that
check `auth.uid()` + server-side PIN verification. Until then, the sync
is convenient and shared, not locked down.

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
- Supabase project + keys, for shared data across all devices (see “Supabase” above — without it, enquiries from another phone stay on that phone)
- WhatsApp Business API / Twilio account, if you want fully automatic background WhatsApp sending
- Admin PIN — set it yourself, do not share it
