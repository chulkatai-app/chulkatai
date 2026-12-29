-- CHULKATAI — 01: Tables, Indexes & Utility Functions
-- Run order: 01_schema.sql -> 02_security_and_storage.sql -> 03_rpcs.sql

create extension if not exists btree_gist with schema extensions;

-- 1. Core Tables
create table public.customer (
  customer_id varchar(20) primary key,
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  full_name varchar(100) not null,
  phone_number varchar(20) not null unique,
  age smallint not null check (age > 0),
  email varchar(100) not null unique,
  registration_date date not null default current_date,
  account_status varchar(10) not null default 'Active' check (account_status in ('Active', 'Inactive', 'Locked'))
);

create table public.salon (
  salon_id varchar(20) primary key,
  manager_auth_user_id uuid unique references auth.users(id) on delete set null,
  manager_name varchar(100) not null,
  manager_contact varchar(20) not null unique,
  manager_email varchar(100) unique,
  salon_name varchar(150) not null,
  salon_address text not null,
  area varchar(100) not null default 'Sylhet',
  salon_logo_url text check (salon_logo_url is null or salon_logo_url not like 'data:%'),
  salon_description text,
  opening_time time not null,
  closing_time time not null check (closing_time > opening_time),
  avg_slot_time_min smallint not null default 20 check (avg_slot_time_min > 0),
  closed_weekdays smallint[] not null default '{}',
  registration_date date not null default current_date,
  account_status varchar(10) not null default 'Draft' check (account_status in ('Active', 'Inactive', 'Draft')),
  rating numeric(2, 1) not null default 0,
  review_count integer not null default 0,
  badge varchar(100)
);

create table public.employee (
  employee_id varchar(20) primary key,
  salon_id varchar(20) not null references public.salon(salon_id) on delete cascade,
  full_name varchar(100) not null,
  contact_number varchar(20),
  specialty varchar(100),
  status varchar(10) not null default 'Active' check (status in ('Active', 'Inactive')),
  rating numeric(2, 1) not null default 0,
  review_count integer not null default 0
);

-- Dev-managed service categories; image_path references an object in the `category-images` bucket
create table public.categories (
  category_id varchar(40) primary key,
  name varchar(80) not null unique,
  parent_group varchar(50) not null check (parent_group in (
    'Haircut & Styling',
    'Beard & Shave',
    'Hair Color & Henna',
    'Facial & Skin Care',
    'Massage & Wash'
  )),
  image_path text not null unique check (
    image_path not like 'data:%'
    and image_path not like 'http://%'
    and image_path not like 'https://%'
    and image_path !~ '\.\.'
  ),
  sort_order smallint not null default 0
);

create table public.service (
  service_id varchar(20) primary key,
  salon_id varchar(20) not null references public.salon(salon_id) on delete cascade,
  service_name varchar(150) not null,
  description text,
  category_id varchar(40) not null references public.categories(category_id) on delete restrict,
  price numeric(10, 2) not null check (price >= 0),
  duration_min smallint not null check (duration_min > 0),
  status varchar(10) not null default 'Active' check (status in ('Active', 'Inactive'))
);

-- Appointments also hold 1:1 queue state and active reschedule proposal
create table public.appointment (
  appointment_id varchar(20) primary key,
  customer_id varchar(20) not null references public.customer(customer_id),
  salon_id varchar(20) not null references public.salon(salon_id),
  employee_id varchar(20) references public.employee(employee_id),
  appointment_date date not null,
  start_time time not null,
  end_time time not null check (end_time > start_time),
  total_price numeric(10, 2) not null default 0 check (total_price >= 0),
  status varchar(20) not null default 'Pending'
    check (status in ('Pending', 'Confirmed', 'Rejected', 'Rescheduled', 'Cancelled', 'In Service', 'Completed')),
  status_note text,
  customer_rating smallint check (customer_rating between 1 and 5),
  queue_position smallint check (queue_position is null or queue_position > 0),
  queue_status varchar(15) check (queue_status is null or queue_status in ('Waiting', 'Arrived', 'In Service', 'Completed')),
  estimated_wait_min smallint,
  proposed_date date,
  proposed_start_time time,
  proposed_end_time time,
  request_date timestamptz not null default now(),
  constraint appointment_proposed_time_check check (
    proposed_end_time is null or proposed_start_time is null or proposed_end_time > proposed_start_time
  ),
  exclude using gist (
    employee_id with =, appointment_date with =,
    tsrange((appointment_date + start_time)::timestamp, (appointment_date + end_time)::timestamp) with &&
  ) where (status in ('Confirmed', 'In Service') and employee_id is not null)
);

create table public.appointment_service (
  appointment_id varchar(20) not null references public.appointment(appointment_id) on delete cascade,
  service_id varchar(20) not null references public.service(service_id),
  price_at_booking numeric(10, 2) not null check (price_at_booking >= 0),
  primary key (appointment_id, service_id)
);

create table public.notification (
  id text primary key,
  recipient_role varchar(10) not null check (recipient_role in ('customer', 'manager')),
  recipient_id varchar(20) not null,
  title varchar(150) not null,
  message text not null,
  type varchar(10) not null check (type in ('info', 'success', 'warning', 'alert')),
  created_at timestamptz not null default now(),
  read boolean not null default false,
  appointment_id varchar(20) references public.appointment(appointment_id) on delete cascade
);

create table public.push_token (
  token text primary key check (token ~ '^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$'),
  recipient_role varchar(10) not null check (recipient_role in ('customer', 'manager')),
  recipient_id varchar(20) not null,
  updated_at timestamptz not null default now()
);

-- 2. Indexes
create index appointment_customer_idx on public.appointment(customer_id);
create index appointment_employee_id_idx on public.appointment(employee_id) where employee_id is not null;
create index appointment_salon_date_idx on public.appointment(salon_id, appointment_date);
create unique index appointment_salon_date_queue_pos_idx
  on public.appointment(salon_id, appointment_date, queue_position)
  where queue_position is not null;
create index appointment_service_service_id_idx on public.appointment_service(service_id);
create index employee_salon_id_idx on public.employee(salon_id);
create index notification_appointment_id_idx on public.notification(appointment_id);
create index push_token_recipient_idx on public.push_token(recipient_role, recipient_id);
create index service_salon_id_idx on public.service(salon_id);
create index service_category_id_idx on public.service(category_id);

-- 3. Utility Functions
create or replace function public.gen_id(prefix text)
returns varchar(20) language sql volatile set search_path = '' as $$
  select (prefix || upper(left(replace(gen_random_uuid()::text, '-', ''), 12)))::varchar(20)
$$;

create or replace function public.normalize_bd_phone(value text)
returns text language sql immutable set search_path = '' as $$
  with d as (select regexp_replace(coalesce(value, ''), '[^0-9]', '', 'g') as v)
  select case when v like '8801%' then '+' || v when v like '01%' then '+88' || v else '+' || v end from d
$$;
