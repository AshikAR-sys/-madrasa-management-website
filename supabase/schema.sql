-- Noor Madrasa — Supabase schema (PostgreSQL)
-- Run this in Supabase Dashboard → SQL Editor when you move off localStorage.
-- Do NOT put the service-role key in frontend code. Use Row Level Security.

create extension if not exists pgcrypto;

create table if not exists tutors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  subject text,
  qualification text,
  class_level text,
  bio text,
  created_at timestamptz default now()
);
create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  age int,
  class_level text,
  parent_name text,
  parent_phone text,
  login_pin_hash text,        -- SHA-256 hash only, never a plain PIN
  parent_pin_hash text,       -- SHA-256 hash only
  notes text,
  created_at timestamptz default now()
);
create index if not exists idx_students_class on students (class_level);
create index if not exists idx_students_parent_phone on students (parent_phone);

create table if not exists timetable (
  id uuid primary key default gen_random_uuid(),
  day text not null,
  time_text text not null,
  subject text,
  class_level text,
  tutor text,
  capacity int default 20,
  meeting_link text,          -- https only; never expose on public pages
  created_at timestamptz default now()
);
create index if not exists idx_timetable_day on timetable (day);

create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references students(id) on delete cascade,
  date date not null,
  status text check (status in ('present','late','absent')),
  unique (student_id, date)
);
create index if not exists idx_attendance_date on attendance (date);
create index if not exists idx_attendance_student on attendance (student_id);

create table if not exists homework (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references students(id) on delete cascade,
  title text not null,
  details text,
  due_date date,
  status text default 'open' check (status in ('open','done')),
  completed_at timestamptz,
  completed_by text,
  created_at timestamptz default now()
);
create index if not exists idx_homework_student on homework (student_id);

create table if not exists fee_reminders (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references students(id) on delete cascade,
  amount numeric,
  label text,
  due_date date,
  status text default 'pending' check (status in ('pending','paid')),
  created_at timestamptz default now()
);
create index if not exists idx_fees_student on fee_reminders (student_id);

create table if not exists progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references students(id) on delete cascade,
  area text not null,          -- Tajweed / Hifz / Quran Reading / Arabic / Akhlaq & Duas
  level int check (level between 1 and 5),
  note text,
  date date default current_date,
  created_at timestamptz default now()
);
create index if not exists idx_progress_student on progress (student_id);

create table if not exists testimonials (
  id uuid primary key default gen_random_uuid(),
  reviewer_name text not null,
  reviewer_role text,
  rating int check (rating between 1 and 5),
  course text,
  source text,
  published boolean default true,
  review_text text not null,
  created_at timestamptz default now()
);

create table if not exists enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  age int,
  phone text not null,
  course text,
  message text,
  guardian_consent boolean not null default false,
  status text default 'New' check (status in ('New','Contacted','Joined','Closed')),
  created_at timestamptz default now()
);
create index if not exists idx_enquiries_phone on enquiries (phone);

-- RLS: enable it, then add policies per role in Supabase.
-- Example pattern (adapt to your auth setup — do not copy blindly):
-- alter table students enable row level security;
-- Students should read only their own row; tutors only their class;
-- admins manage all. Service-role access stays server-side only.
