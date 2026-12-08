# Database

PostgreSQL schema for Supabase (free tier). **15 tables** + Row Level
Security policies.

- **`schema.sql`** — the whole schema in one file. Run it once in the
  Supabase Dashboard → SQL Editor → New query → paste → Run. It is safe to
  re-run: every table uses `create table if not exists`.
- Tables: tutors, students, timetable, attendance, homework,
  fee_reminders, progress, testimonials, enquiries, announcements,
  questions, marks, leave_requests, activity_log, settings.
- The app also works without Supabase (localStorage-only). When Supabase is
  live, the shared tables sync across all devices.
- **Honest note:** RLS is on, but there is no Supabase Auth yet — the site
  uses its own PIN logins and the anon key. Anyone who reads the anon key
  from the site can read/write rows via the API. See the note at the bottom
  of `schema.sql` and the README section “Supabase security — read this
  honestly” before calling the data “fully secure”.
