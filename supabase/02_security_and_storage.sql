-- CHULKATAI — 02: Auth Linking, RLS Policies, Grants, Storage & Seed Categories
-- Run order: 01_schema.sql -> 02_security_and_storage.sql -> 03_rpcs.sql

-- 1. Notification & Auth Linking Triggers
create or replace function public.notify(
  p_role varchar, p_recipient varchar, p_title text, p_msg text, p_type varchar, p_appt_id varchar
) returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.notification (id, recipient_role, recipient_id, title, message, type, appointment_id)
  values (gen_random_uuid()::text, p_role, p_recipient, p_title, p_msg, p_type, p_appt_id)
$$;

create or replace function public.link_verified_phone()
returns trigger language plpgsql security definer set search_path = public, auth, extensions as $$
declare
  phone text := public.normalize_bd_phone(coalesce(new.phone, new.raw_user_meta_data ->> 'phone_number'));
  user_email text := lower(nullif(new.email, ''));
  signup_role text := lower(coalesce(new.raw_user_meta_data ->> 'role', ''));
  v_cid varchar(20);
begin
  if tg_op = 'UPDATE' and not (
    (new.email_confirmed_at is not null and old.email_confirmed_at is null)
    or (new.phone_confirmed_at is not null and old.phone_confirmed_at is null)
  ) then return new; end if;
  if new.email_confirmed_at is null and new.phone_confirmed_at is null then return new; end if;

  update public.salon set manager_auth_user_id = new.id
  where manager_auth_user_id is null
    and ((new.phone_confirmed_at is not null and public.normalize_bd_phone(manager_contact) = phone)
      or (new.email_confirmed_at is not null and lower(manager_email) = user_email));
  if found or signup_role = 'manager' then return new; end if;

  select customer_id into v_cid from public.customer where auth_user_id = new.id;
  if found then
    update public.customer
    set phone_number = case when new.phone_confirmed_at is not null and phone <> '+' then phone else phone_number end,
        email = coalesce(case when new.email_confirmed_at is not null then user_email end, email)
    where customer_id = v_cid;
    return new;
  end if;

  update public.customer set auth_user_id = new.id
  where auth_user_id is null and ((new.email_confirmed_at is not null and lower(email) = user_email)
    or (new.phone_confirmed_at is not null and public.normalize_bd_phone(phone_number) = phone));
  if found then return new; end if;

  if nullif(trim(new.raw_user_meta_data ->> 'full_name'), '') is null or nullif(new.raw_user_meta_data ->> 'age', '') is null or user_email is null then
    raise exception 'New customer sign-up requires full name, age, and email address.';
  end if;
  if phone !~ '^\+8801[3-9][0-9]{8}$' then
    raise exception 'New customer sign-up requires a valid Bangladesh phone number.';
  end if;

  insert into public.customer (customer_id, auth_user_id, full_name, phone_number, age, email)
  values ('CUST-' || left(replace(new.id::text, '-', ''), 15), new.id, trim(new.raw_user_meta_data ->> 'full_name'), phone, (new.raw_user_meta_data ->> 'age')::smallint, user_email);
  return new;
end;
$$;

create trigger link_verified_phone_to_profile after insert on auth.users for each row execute function public.link_verified_phone();
create trigger link_verified_phone_after_confirmation after update of email_confirmed_at, phone_confirmed_at on auth.users for each row execute function public.link_verified_phone();
revoke all on function public.link_verified_phone() from public, anon, authenticated;
revoke all on function public.notify(varchar, varchar, text, text, varchar, varchar) from public, anon, authenticated;

-- 2. RLS Helpers
create or replace function public.current_customer_id()
returns varchar language sql stable security definer set search_path = '' as $$
  select customer_id from public.customer where auth_user_id = (select auth.uid()) limit 1
$$;

create or replace function public.can_manage_salon(target_salon_id varchar)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.salon where salon_id = target_salon_id and manager_auth_user_id = (select auth.uid()))
$$;

create or replace function public.can_access_appointment(target_appointment_id varchar)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.appointment a where a.appointment_id = target_appointment_id and (a.customer_id = public.current_customer_id() or public.can_manage_salon(a.salon_id)))
$$;

create or replace function public.can_manage_salon_image(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select
    (select auth.uid()) is not null
    and (storage.foldername(object_name))[1] = (select auth.uid())::text
    and object_name ~* '^[0-9a-f-]+/cover\.(jpg|jpeg|png|webp)$'
    and not exists (select 1 from public.customer c where c.auth_user_id = (select auth.uid()))
$$;

-- 3. Row-Level Security Policies
alter table public.customer enable row level security;
alter table public.salon enable row level security;
alter table public.employee enable row level security;
alter table public.categories enable row level security;
alter table public.service enable row level security;
alter table public.appointment enable row level security;
alter table public.appointment_service enable row level security;
alter table public.notification enable row level security;
alter table public.push_token enable row level security;

create policy customer_read_self on public.customer for select to authenticated
  using (auth_user_id = (select auth.uid()));

create policy salon_read_all on public.salon for select to anon, authenticated
  using (account_status = 'Active' or manager_auth_user_id = (select auth.uid()));

create policy employee_read_all on public.employee for select to anon, authenticated
  using ((status = 'Active' and exists (select 1 from public.salon s where s.salon_id = employee.salon_id and s.account_status = 'Active')) or public.can_manage_salon(salon_id));
create policy employee_insert_managed on public.employee for insert to authenticated
  with check (public.can_manage_salon(salon_id));
create policy employee_update_managed on public.employee for update to authenticated
  using (public.can_manage_salon(salon_id))
  with check (public.can_manage_salon(salon_id));

create policy categories_read_all on public.categories for select to anon, authenticated
  using (true);

create policy service_read_all on public.service for select to anon, authenticated
  using ((status = 'Active' and exists (select 1 from public.salon s where s.salon_id = service.salon_id and s.account_status = 'Active')) or public.can_manage_salon(salon_id));
create policy service_insert_managed on public.service for insert to authenticated
  with check (public.can_manage_salon(salon_id));
create policy service_update_managed on public.service for update to authenticated
  using (public.can_manage_salon(salon_id))
  with check (public.can_manage_salon(salon_id));

create policy appointment_read_related on public.appointment for select to authenticated
  using (customer_id = public.current_customer_id() or public.can_manage_salon(salon_id));
create policy appointment_service_read_related on public.appointment_service for select to authenticated
  using (public.can_access_appointment(appointment_id));

create policy notification_read_self on public.notification for select to authenticated
  using ((recipient_role = 'customer' and recipient_id = public.current_customer_id()) or (recipient_role = 'manager' and public.can_manage_salon(recipient_id)));
create policy notification_mark_read on public.notification for update to authenticated
  using ((recipient_role = 'customer' and recipient_id = public.current_customer_id()) or (recipient_role = 'manager' and public.can_manage_salon(recipient_id)))
  with check ((recipient_role = 'customer' and recipient_id = public.current_customer_id()) or (recipient_role = 'manager' and public.can_manage_salon(recipient_id)));
create policy notification_delete_self on public.notification for delete to authenticated
  using ((recipient_role = 'customer' and recipient_id = public.current_customer_id()) or (recipient_role = 'manager' and public.can_manage_salon(recipient_id)));

-- 4. Explicit Table & Column Grants
grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon, authenticated;
revoke insert, update, delete, truncate on public.categories from public, anon, authenticated;
grant select (
  salon_id, salon_name, salon_address, area, salon_logo_url, salon_description,
  opening_time, closing_time, avg_slot_time_min, closed_weekdays,
  registration_date, account_status, rating, review_count, badge
) on public.salon to anon;
grant select (employee_id, salon_id, full_name, specialty, status, rating, review_count) on public.employee to anon;
grant select on public.salon, public.employee to authenticated;
grant select on public.categories, public.service to anon, authenticated;
grant select on public.customer, public.appointment, public.appointment_service, public.notification to authenticated;
grant insert, update on public.employee, public.service to authenticated;
grant update (read), delete on public.notification to authenticated;

-- 5. Storage Buckets & Narrow Policies
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('salon-images', 'salon-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('category-images', 'category-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

revoke all on function public.can_manage_salon_image(text) from public, anon;
grant execute on function public.can_manage_salon_image(text) to authenticated;

create policy salon_images_manager_select on storage.objects for select to authenticated
  using (bucket_id = 'salon-images' and public.can_manage_salon_image(name));
create policy salon_images_manager_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'salon-images' and public.can_manage_salon_image(name));
create policy salon_images_manager_update on storage.objects for update to authenticated
  using (bucket_id = 'salon-images' and public.can_manage_salon_image(name))
  with check (bucket_id = 'salon-images' and public.can_manage_salon_image(name));
create policy salon_images_manager_delete on storage.objects for delete to authenticated
  using (bucket_id = 'salon-images' and public.can_manage_salon_image(name));

-- 6. Seed 15 Base Categories
insert into public.categories (category_id, name, parent_group, image_path, sort_order) values
  ('haircut-normal',  'Haircut & Styling',     'Haircut & Styling',  'haircut-styling.jpg',     1),
  ('fade-design',     'Fade & Design Cut',     'Haircut & Styling',  'fade-design-cut.jpg',     2),
  ('kids-haircut',    'Kids Haircut',          'Haircut & Styling',  'kids-haircut.jpg',        3),
  ('hair-styling',    'Hair Styling',          'Haircut & Styling',  'hair-styling.jpg',        4),
  ('hair-treatment',  'Hair Spa & Treatment',  'Haircut & Styling',  'hair-spa-treatment.jpg',  5),
  ('beard-trim',      'Beard & Shave',         'Beard & Shave',      'beard-shave.jpg',         6),
  ('classic-shave',   'Classic Shave',         'Beard & Shave',      'classic-shave.jpg',       7),
  ('hot-towel-shave', 'Hot Towel Shave',       'Beard & Shave',      'hot-towel-shave.jpg',     8),
  ('hair-color',      'Hair Color & Henna',    'Hair Color & Henna', 'hair-color-henna.jpg',    9),
  ('henna-mehedi',    'Henna & Mehedi',        'Hair Color & Henna', 'henna-mehedi.jpg',        10),
  ('beard-color',     'Beard Color',           'Hair Color & Henna', 'beard-color.jpg',         11),
  ('facial-cleanup',  'Facial & Skin Care',    'Facial & Skin Care', 'facial-skin-care.jpg',    12),
  ('face-mask',       'Black Mask & Detox',    'Facial & Skin Care', 'black-mask-detox.jpg',    13),
  ('head-massage',    'Head & Oil Massage',    'Massage & Wash',     'head-oil-massage.jpg',    14),
  ('hair-wash',       'Hair Wash & Rinse',     'Massage & Wash',     'hair-wash-rinse.jpg',     15)
on conflict (category_id) do nothing;
