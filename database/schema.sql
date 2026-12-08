-- Noor Madrasa — Supabase schema (PostgreSQL)
-- Run this in Supabase Dashboard → SQL Editor (once).
-- Then set SUPABASE_URL + SUPABASE_ANON_KEY in Vercel → Settings →
-- Environment Variables, and redeploy. The site reads them at run time
-- from the /api/config.js serverless function — they are NEVER in git.
--
-- IDs are TEXT, not UUID: the app's local ids are strings such as
-- 'seed-ashik' and uid() values (base-36). New rows created by SQL get
-- a UUID string as their id via the default below.
-- Do NOT put the service-role key in frontend code. See the RLS note
-- at the bottom of this file before you decide this is "secure".

create extension if not exists pgcrypto;

create table if not exists tutors (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  subject text,
  qualification text,
  class_level text,
  phone text,
  bio text,
  pin_hash text,             -- SHA-256 hash only, never a plain PIN; set by the admin
  created_at timestamptz default now()
);
-- Live projects created before this column existed need it added:
alter table tutors add column if not exists pin_hash text;
create table if not exists students (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  age int,
  class_level text,
  parent_name text,
  parent_phone text,
  address text,
  login_pin_hash text,        -- SHA-256 hash only, never a plain PIN
  parent_pin_hash text,       -- SHA-256 hash only
  notes text,
  subjects text,              -- comma-separated subject names, set by the admin in the Students tab
  created_at timestamptz default now()
);
-- Live projects created before this column existed need it added:
alter table students add column if not exists subjects text;
create index if not exists idx_students_class on students (class_level);
create index if not exists idx_students_parent_phone on students (parent_phone);

create table if not exists timetable (
  id text primary key default gen_random_uuid()::text,
  day text not null,
  time text not null,
  subject text,
  class_level text,
  tutor text,
  capacity int default 20,
  meeting_link text,          -- https only; never expose on public pages
  created_at timestamptz default now()
);
create index if not exists idx_timetable_day on timetable (day);

create table if not exists attendance (
  student_id text references students(id) on delete cascade,
  date date not null,
  status text check (status in ('present','late','absent')),
  primary key (student_id, date)
);
create index if not exists idx_attendance_date on attendance (date);
create index if not exists idx_attendance_student on attendance (student_id);

create table if not exists homework (
  id text primary key default gen_random_uuid()::text,
  student_id text references students(id) on delete cascade,
  title text not null,
  details text,
  due_date date,
  status text default 'open' check (status in ('open','done')),
  completed_at timestamptz,
  completed_by text,
  whatsapp_sent int default 0,
  created_at timestamptz default now()
);
create index if not exists idx_homework_student on homework (student_id);

create table if not exists fee_reminders (
  id text primary key default gen_random_uuid()::text,
  student_id text references students(id) on delete cascade,
  amount numeric,
  label text,
  due_date date,
  status text default 'pending' check (status in ('pending','paid')),
  whatsapp_sent int default 0,
  created_at timestamptz default now()
);
create index if not exists idx_fees_student on fee_reminders (student_id);

create table if not exists progress (
  id text primary key default gen_random_uuid()::text,
  student_id text references students(id) on delete cascade,
  area text not null,          -- Tajweed / Hifz / Quran Reading / Arabic / Akhlaq & Duas
  level int check (level between 1 and 5),
  note text,
  date date default current_date,
  created_at timestamptz default now()
);
create index if not exists idx_progress_student on progress (student_id);

create table if not exists testimonials (
  id text primary key default gen_random_uuid()::text,
  reviewer_name text not null,
  reviewer_role text,
  rating int check (rating between 1 and 5),
  course text,
  source text,
  published boolean default true,
  screenshot_url text,
  review_text text not null,
  created_at timestamptz default now()
);

create table if not exists enquiries (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  parent_name text,
  age int,
  phone text not null,
  country text,
  dial_code text,
  course text,
  message text,
  guardian_consent boolean not null default false,
  status text default 'New' check (status in ('New','Contacted','Joined','Closed')),
  created_at timestamptz default now()
);
create index if not exists idx_enquiries_phone on enquiries (phone);

create table if not exists announcements (
  id text primary key default gen_random_uuid()::text,
  text text not null,
  created_at timestamptz default now()
);

-- Questions (doubts) asked by students and parents to a CHOSEN tutor.
-- asker_role is 'student' or 'parent'; student_name is the student
-- asking (or the child, when a parent asks on their behalf); tutor_name
-- is the tutor the question was sent to (matched by name in the app).
-- The app scopes "My Questions" by asker name + role, the tutor's
-- list by tutor name, and the admin sees every row.
create table if not exists questions (
  id text primary key default gen_random_uuid()::text,
  asker_name text,
  asker_role text check (asker_role in ('student','parent')),
  student_name text,
  tutor_name text,
  question text not null,
  answer text,
  status text default 'pending' check (status in ('pending','answered')),
  created_at timestamptz default now(),
  answered_at timestamptz
);
create index if not exists idx_questions_tutor on questions (tutor_name);
create index if not exists idx_questions_status on questions (status);

-- Marks (test scores) added by the admin or a tutor for a student.
-- student_name is the student's name (matched by name in the app,
-- like questions match tutor_name). Students and parents see marks
-- read-only in My Profile / Your Child Profile; tutors only add
-- marks for their own class's students.
create table if not exists marks (
  id text primary key default gen_random_uuid()::text,
  student_name text,
  subject text,
  test_name text,
  marks_obtained numeric,
  total_marks numeric,
  date text,
  added_by text,
  created_at timestamptz default now()
);
create index if not exists idx_marks_student on marks (student_name);
create index if not exists idx_marks_date on marks (date);

-- Leave requests from students and parents, decided by the tutor of
-- the student's class (or the admin). asker_role is 'student' or
-- 'parent'; student_name is the student taking leave (or the child,
-- when a parent applies on their behalf). The app scopes "My Leave
-- Requests" by asker name + role, the tutor's list to their own
-- class's students, and the admin sees every row.
create table if not exists leave_requests (
  id text primary key default gen_random_uuid()::text,
  student_name text,
  asker_name text,
  asker_role text check (asker_role in ('student','parent')),
  from_date text,
  to_date text,
  reason text not null,
  status text default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by text,
  review_note text,
  created_at timestamptz default now(),
  decided_at timestamptz
);
create index if not exists idx_leave_student on leave_requests (student_name);
create index if not exists idx_leave_status on leave_requests (status);

create table if not exists activity_log (
  id text primary key default gen_random_uuid()::text,
  kind text,
  detail text,
  actor text,
  created_at timestamptz default now()
);
create index if not exists idx_activity_created on activity_log (created_at);

-- App settings + attendance notes live here as JSON values.
-- key 'settings'        -> the madrasa settings object (name, timings,
--                          phone, email, whatsapp, address, ...)
-- key 'attendance_meta' -> { "2026-12-05": {markedBy, at, note}, ... }
create table if not exists settings (
  key text primary key,
  value text not null
);

-- ------------------------------------------------------------------
-- Row Level Security — READ THIS HONESTLY
-- ------------------------------------------------------------------
-- RLS is ENABLED on every table below, with policies that let the
-- anonymous (public) key do what the site needs: anyone may read the
-- public content, anyone may submit an enquiry, and the portal (which
-- has no Supabase Auth login — it uses the site's own PIN logins)
-- reads/writes the management tables through the same anonymous key.
--
-- That means: ANYONE who can read the anon key out of the site's
-- JavaScript can also read and write every row through the Supabase
-- API directly. The anon key is publishable by design, and these
-- policies do NOT make the data admin-only. In particular:
--   * student / parent PIN hashes live in the students table. They are
--     SHA-256 of a 4–6 digit PIN, so a determined person with the hash
--     can brute-force the PIN offline. Keep PINs 6 digits, and treat
--     this as a known weakness until server-side login exists.
--   * the admin PIN hash lives in the settings table (key
--     admin_pin_hash), SHA-256 only, never the plain PIN. Inside the
--     app only Nilofar can log in as admin and only she can change it
--     (current PIN required), and a fresh device cannot set its own.
--     BUT anyone with the anon key could overwrite that row directly
--     through the API and lock the admin out — the app cannot stop a
--     direct API write. Same brute-force warning as above.
-- Real admin-only protection needs Supabase Auth (admin signs in with
-- email) + policies that check auth.uid(), plus a server function for
-- PIN verification. That is a future upgrade, not this one. Do NOT
-- tell parents or the admin that the data is "fully secure" — it is
-- shared and synced, and obscurity of the URL is not protection.

alter table tutors enable row level security;
alter table students enable row level security;
alter table timetable enable row level security;
alter table attendance enable row level security;
alter table homework enable row level security;
alter table fee_reminders enable row level security;
alter table progress enable row level security;
alter table testimonials enable row level security;
alter table enquiries enable row level security;
alter table announcements enable row level security;
alter table questions enable row level security;
alter table marks enable row level security;
alter table leave_requests enable row level security;
alter table activity_log enable row level security;
alter table settings enable row level security;

-- Public content: anyone may read. Management tables: the portal works
-- through the anon key, so anon may read/write them too (see warning).
do $$ begin
  if not exists (select 1 from pg_policies where tablename='tutors' and policyname='anon all') then
    create policy "anon all" on tutors for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='students' and policyname='anon all') then
    create policy "anon all" on students for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='timetable' and policyname='anon all') then
    create policy "anon all" on timetable for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='attendance' and policyname='anon all') then
    create policy "anon all" on attendance for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='homework' and policyname='anon all') then
    create policy "anon all" on homework for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='fee_reminders' and policyname='anon all') then
    create policy "anon all" on fee_reminders for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='progress' and policyname='anon all') then
    create policy "anon all" on progress for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='testimonials' and policyname='anon all') then
    create policy "anon all" on testimonials for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='enquiries' and policyname='anon all') then
    create policy "anon all" on enquiries for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='announcements' and policyname='anon all') then
    create policy "anon all" on announcements for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='questions' and policyname='anon all') then
    create policy "anon all" on questions for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='marks' and policyname='anon all') then
    create policy "anon all" on marks for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='leave_requests' and policyname='anon all') then
    create policy "anon all" on leave_requests for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='activity_log' and policyname='anon all') then
    create policy "anon all" on activity_log for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='settings' and policyname='anon all') then
    create policy "anon all" on settings for all to anon using (true) with check (true);
  end if;
end $$;
