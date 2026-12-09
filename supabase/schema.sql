-- ============================================================================
-- Star Maker Coaching Centre — Supabase Database Schema & RLS Policies
-- Safe to run multiple times (uses IF NOT EXISTS and ON CONFLICT DO NOTHING).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Student Enquiries (Public INSERT only; reads restricted to admin)
-- ----------------------------------------------------------------------------
create table if not exists public.student_enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  phone text not null check (phone ~ '^[0-9+\-\s]{10,16}$'),
  class_track text not null,
  school text,
  address text not null check (char_length(trim(address)) between 3 and 300),
  message text,
  created_at timestamptz not null default now()
);

alter table public.student_enquiries enable row level security;

drop policy if exists "Allow public enquiry submissions" on public.student_enquiries;
create policy "Allow public enquiry submissions"
  on public.student_enquiries
  for insert
  to anon, authenticated
  with check (true);

-- ----------------------------------------------------------------------------
-- 2. Admission Applications (Public INSERT only; student records stay private)
-- ----------------------------------------------------------------------------
create table if not exists public.admission_applications (
  id uuid primary key default gen_random_uuid(),
  student_name text not null check (char_length(trim(student_name)) between 2 and 120),
  dob date not null,
  gender text not null check (gender in ('Male', 'Female', 'Other')),
  student_phone text,
  father_name text not null check (char_length(trim(father_name)) between 2 and 120),
  mother_name text not null check (char_length(trim(mother_name)) between 2 and 120),
  parent_phone text not null check (parent_phone ~ '^[0-9+\-\s]{10,16}$'),
  email text,
  course text not null,
  board text not null,
  school_name text not null check (char_length(trim(school_name)) between 2 and 200),
  full_address text not null check (char_length(trim(full_address)) between 5 and 350),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'enrolled', 'rejected')),
  created_at timestamptz not null default now()
);

alter table public.admission_applications enable row level security;

drop policy if exists "Allow public admission submissions" on public.admission_applications;
create policy "Allow public admission submissions"
  on public.admission_applications
  for insert
  to anon, authenticated
  with check (true);

-- ----------------------------------------------------------------------------
-- 3. Contact Messages (Public INSERT only; reads restricted to admin)
-- ----------------------------------------------------------------------------
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  contact_info text not null check (char_length(trim(contact_info)) between 5 and 160),
  subject text,
  message text not null check (char_length(trim(message)) between 5 and 2000),
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

drop policy if exists "Allow public contact messages" on public.contact_messages;
create policy "Allow public contact messages"
  on public.contact_messages
  for insert
  to anon, authenticated
  with check (true);

-- ----------------------------------------------------------------------------
-- 4. Courses (Public SELECT for active courses; writes restricted to admin)
-- ----------------------------------------------------------------------------
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  badge text not null,
  subtitle text not null,
  tags text[] not null default '{}',
  modal_meta text not null,
  template_id text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.courses enable row level security;

drop policy if exists "Allow public read of active courses" on public.courses;
create policy "Allow public read of active courses"
  on public.courses
  for select
  to anon, authenticated
  using (is_active = true);

insert into public.courses (slug, title, badge, subtitle, tags, modal_meta, template_id, sort_order)
values
  (
    'foundation-6-10',
    'Foundation Batch',
    'Class 6th – 10th',
    'CBSE & BSEB Curriculum',
    array['Mathematics', 'English', 'Science', 'Weekly Tests'],
    'CBSE & BSEB Board | Complete Academic Coaching',
    'tpl-foundation',
    1
  ),
  (
    'senior-secondary-11-12',
    'Senior Secondary & Physics',
    'Class 11th – 12th',
    'Board Exam & Concept Mastery',
    array['Physics', 'Maths', 'Chemistry', 'Biology', 'Numericals', '3D Labs'],
    'PCM & PCB Streams | CBSE & BSEB Boards',
    'tpl-senior',
    2
  ),
  (
    'neet-jee-track',
    'NEET & JEE Track',
    'Competitive',
    'Medical & Engineering Foundation',
    array['NEET Physics', 'JEE Mains', 'PYQ Practice'],
    'Competitive Exam Preparation',
    'tpl-competitive',
    3
  )
on conflict (slug) do nothing;

-- ----------------------------------------------------------------------------
-- 5. Notices (Public SELECT for active notices; writes restricted to admin)
-- ----------------------------------------------------------------------------
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  category text not null default 'Announcement',
  is_active boolean not null default true,
  published_at timestamptz not null default now()
);

alter table public.notices enable row level security;

drop policy if exists "Allow public read of active notices" on public.notices;
create policy "Allow public read of active notices"
  on public.notices
  for select
  to anon, authenticated
  using (is_active = true);

insert into public.notices (title, body, category)
select
  'New Batches & Scholarship Test 2026',
  'Admissions open for Class 6th–12th (CBSE & BSEB) and NEET / JEE Foundation batches. Call +91 70911 08749 for free demo classes.',
  'Admissions'
where not exists (select 1 from public.notices);
