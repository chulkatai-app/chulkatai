-- CHULKATAI — 03: Application RPCs & Execute Grants
-- Run order: 01_schema.sql -> 02_security_and_storage.sql -> 03_rpcs.sql

create or replace function public.get_managed_customer_summaries()
returns table (customer_id varchar(20), full_name varchar(100), phone_number varchar(20))
language sql stable security definer set search_path = '' as $$
  select distinct c.customer_id, c.full_name, c.phone_number
  from public.customer c
  join public.appointment a on a.customer_id = c.customer_id
  where public.can_manage_salon(a.salon_id)
$$;

create or replace function public.get_salon_busy_slots(p_salon_id varchar, p_date date)
returns table (appointment_date date, start_time time, end_time time, employee_id varchar(20))
language sql stable security definer set search_path = '' as $$
  select a.appointment_date, a.start_time, a.end_time, a.employee_id
  from public.appointment a
  join public.salon s on s.salon_id = a.salon_id
  where a.salon_id = p_salon_id
    and a.appointment_date = p_date
    and s.account_status = 'Active'
    and a.status in ('Pending', 'Confirmed', 'In Service')
$$;

create or replace function public.get_salon_queue_counts()
returns table (salon_id varchar(20), active_count integer)
language sql stable security definer set search_path = '' as $$
  select a.salon_id, count(*)::integer as active_count
  from public.appointment a
  join public.salon s on s.salon_id = a.salon_id
  where s.account_status = 'Active'
    and a.appointment_date = (now() at time zone 'Asia/Dhaka')::date
    and a.queue_position is not null
    and a.queue_status in ('Waiting', 'Arrived', 'In Service')
  group by a.salon_id
$$;

create or replace function public.get_my_queue_ahead()
returns table (appointment_id varchar(20), ahead_count integer)
language sql stable security definer set search_path = '' as $$
  select a.appointment_id, (
    select count(*)::integer
    from public.appointment other
    where other.salon_id = a.salon_id
      and other.appointment_date = a.appointment_date
      and other.queue_position is not null
      and other.queue_position < a.queue_position
      and other.queue_status in ('Waiting', 'Arrived', 'In Service')
  ) as ahead_count
  from public.appointment a
  where a.customer_id = public.current_customer_id()
    and a.queue_position is not null
    and a.queue_status in ('Waiting', 'Arrived', 'In Service')
$$;

create or replace function public.create_appointment_request(
  p_salon_id varchar, p_service_ids varchar[], p_appointment_date date, p_start_time time, p_employee_id varchar default null
)
returns public.appointment language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_cid varchar := public.current_customer_id();
  v_cname text;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_now_time time := (now() at time zone 'Asia/Dhaka')::time;
  svc_cnt integer; dur integer; tot numeric(10, 2);
  v_busy_barbers integer; v_unassigned_overlaps integer;
  v_conflict_start time; v_conflict_end time;
  cap integer; appt_end time; s_row public.salon%rowtype; new_appt public.appointment%rowtype;
begin
  if v_cid is null then raise exception 'Sign in with a customer account to book.'; end if;
  select full_name into v_cname from public.customer where customer_id = v_cid and account_status = 'Active';
  if v_cname is null then raise exception 'Customer account is not active.'; end if;
  if p_service_ids is null or cardinality(p_service_ids) = 0 or p_start_time is null or p_appointment_date is null then raise exception 'Invalid booking details.'; end if;
  if p_appointment_date < v_today or p_appointment_date > (v_today + 2) then
    raise exception 'Bookings are only allowed from today up to 2 days ahead.';
  end if;
  if p_appointment_date = v_today and p_start_time < v_now_time then
    raise exception 'Selected time has already passed. Please choose a future time.';
  end if;

  select * into s_row from public.salon where salon_id = p_salon_id and account_status = 'Active';
  if not found or extract(dow from p_appointment_date)::smallint = any(s_row.closed_weekdays) then raise exception 'Salon is unavailable on this date.'; end if;

  select count(distinct service_id), coalesce(sum(duration_min), 0), coalesce(sum(price), 0) into svc_cnt, dur, tot
  from public.service where salon_id = p_salon_id and status = 'Active' and service_id = any(p_service_ids);
  if svc_cnt <> cardinality(p_service_ids) then raise exception 'Selected services unavailable.'; end if;

  if (extract(epoch from p_start_time) / 60) + dur >= 1440 then raise exception 'Selected time extends past midnight. Choose an earlier time.'; end if;
  appt_end := p_start_time + make_interval(mins => dur);
  if p_start_time < s_row.opening_time or appt_end > s_row.closing_time then
    raise exception 'Please choose a time within salon hours (% – %).', to_char(s_row.opening_time, 'HH12:MI AM'), to_char(s_row.closing_time, 'HH12:MI AM');
  end if;

  perform pg_advisory_xact_lock(hashtext(p_salon_id), hashtext(p_appointment_date::text));
  if p_employee_id is not null then
    if not exists (select 1 from public.employee where employee_id = p_employee_id and salon_id = p_salon_id and status = 'Active') then raise exception 'Selected barber is unavailable.'; end if;
    select a.start_time, a.end_time into v_conflict_start, v_conflict_end from public.appointment a
    where a.employee_id = p_employee_id and a.appointment_date = p_appointment_date and a.status in ('Pending', 'Confirmed', 'In Service') and a.start_time < appt_end and a.end_time > p_start_time
    order by a.start_time limit 1;
    if found then
      raise exception 'This time overlaps with an existing booking for the selected barber (% – %). Please change the time before placing your order.', to_char(v_conflict_start, 'HH12:MI AM'), to_char(v_conflict_end, 'HH12:MI AM');
    end if;
  end if;

  select greatest(1, count(*)) into cap from public.employee where salon_id = p_salon_id and status = 'Active';
  select count(distinct a.employee_id) filter (where a.employee_id is not null), count(*) filter (where a.employee_id is null)
    into v_busy_barbers, v_unassigned_overlaps
  from public.appointment a where a.salon_id = p_salon_id and a.appointment_date = p_appointment_date and a.status in ('Pending', 'Confirmed', 'In Service') and a.start_time < appt_end and a.end_time > p_start_time;
  if (v_busy_barbers + v_unassigned_overlaps) >= cap then
    select a.start_time, a.end_time into v_conflict_start, v_conflict_end from public.appointment a
    where a.salon_id = p_salon_id and a.appointment_date = p_appointment_date and a.status in ('Pending', 'Confirmed', 'In Service') and a.start_time < appt_end and a.end_time > p_start_time
    order by a.start_time limit 1;
    raise exception 'This time overlaps with an existing salon booking (% – %). Please change the time before placing your order.', to_char(v_conflict_start, 'HH12:MI AM'), to_char(v_conflict_end, 'HH12:MI AM');
  end if;

  insert into public.appointment (appointment_id, customer_id, salon_id, employee_id, appointment_date, start_time, end_time, total_price, status)
  values (public.gen_id('APT-'), v_cid, p_salon_id, p_employee_id, p_appointment_date, p_start_time, appt_end, tot, 'Pending') returning * into new_appt;
  insert into public.appointment_service (appointment_id, service_id, price_at_booking)
  select new_appt.appointment_id, service_id, price from public.service where salon_id = p_salon_id and status = 'Active' and service_id = any(p_service_ids);
  perform public.notify('manager', p_salon_id, 'New Appointment Request', format('%s requested %s at %s.', v_cname, p_appointment_date, to_char(p_start_time, 'HH12:MI AM')), 'info', new_appt.appointment_id);
  return new_appt;
end;
$$;

create or replace function public.manage_appointment(
  p_action text, p_appointment_id varchar, p_employee_id varchar default null, p_queue_status varchar default null, p_reason text default null
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  appt public.appointment%rowtype;
  v_emp varchar(20);
  v_avg_slot smallint;
  v_pos integer;
  n_title text;
  n_msg text;
  n_type varchar(10) := 'info';
begin
  select * into appt from public.appointment where appointment_id = p_appointment_id for update;
  if not found or not public.can_manage_salon(appt.salon_id) then raise exception 'Access denied.'; end if;

  if p_action = 'confirm' then
    if appt.status <> 'Pending' then raise exception 'Only pending bookings can be confirmed.'; end if;
    perform pg_advisory_xact_lock(hashtext(appt.salon_id), hashtext(appt.appointment_date::text));
    if appt.employee_id is not null then
      if p_employee_id is not null and p_employee_id <> appt.employee_id then
        raise exception 'Customer selected a specific barber. You cannot change the barber.';
      end if;
      v_emp := appt.employee_id;
    else
      v_emp := p_employee_id;
      if v_emp is null then
        select e.employee_id into v_emp from public.employee e where e.salon_id = appt.salon_id and e.status = 'Active'
          and not exists (
            select 1 from public.appointment a
            where a.employee_id = e.employee_id and a.appointment_id <> appt.appointment_id
              and a.appointment_date = appt.appointment_date and a.status in ('Confirmed', 'In Service')
              and a.start_time < appt.end_time and a.end_time > appt.start_time
          )
        order by e.employee_id limit 1;
      end if;
    end if;
    if v_emp is null or not exists (select 1 from public.employee e where e.employee_id = v_emp and e.salon_id = appt.salon_id and e.status = 'Active') then
      raise exception 'Please assign an active barber from your salon.';
    end if;
    if exists (
      select 1 from public.appointment a
      where a.employee_id = v_emp and a.appointment_id <> appt.appointment_id
        and a.appointment_date = appt.appointment_date and a.status in ('Confirmed', 'In Service')
        and a.start_time < appt.end_time and a.end_time > appt.start_time
    ) then
      raise exception 'The selected barber already has a confirmed overlapping appointment at this time.';
    end if;
    select avg_slot_time_min into v_avg_slot from public.salon where salon_id = appt.salon_id;
    select coalesce(max(queue_position), 0) + 1 into v_pos
    from public.appointment where salon_id = appt.salon_id and appointment_date = appt.appointment_date;
    update public.appointment
    set status = 'Confirmed',
        employee_id = v_emp,
        status_note = 'Confirmed by manager',
        queue_position = coalesce(queue_position, v_pos),
        queue_status = 'Waiting',
        estimated_wait_min = greatest(0, (coalesce(queue_position, v_pos) - 1) * coalesce(v_avg_slot, 20)),
        proposed_date = null, proposed_start_time = null, proposed_end_time = null
    where appointment_id = p_appointment_id;
    n_title := 'Appointment Confirmed'; n_msg := 'Your appointment has been confirmed.'; n_type := 'success';
  elsif p_action = 'reject' then
    if appt.status <> 'Pending' then raise exception 'Only pending requests can be declined.'; end if;
    update public.appointment
    set status = 'Rejected',
        status_note = coalesce(nullif(trim(p_reason), ''), 'Slot unavailable'),
        proposed_date = null, proposed_start_time = null, proposed_end_time = null
    where appointment_id = p_appointment_id;
    n_title := 'Appointment Declined'; n_msg := coalesce(nullif(trim(p_reason), ''), 'The salon declined this request.'); n_type := 'alert';
  elsif p_action = 'cancel' then
    if appt.status in ('Completed', 'Cancelled', 'Rejected') then raise exception 'This appointment can no longer be cancelled.'; end if;
    update public.appointment
    set status = 'Cancelled',
        status_note = coalesce(nullif(trim(p_reason), ''), 'Cancelled by manager'),
        queue_status = case when queue_position is not null then 'Completed' else null end,
        estimated_wait_min = case when queue_position is not null then 0 else null end,
        proposed_date = null, proposed_start_time = null, proposed_end_time = null
    where appointment_id = p_appointment_id;
    n_title := 'Appointment Cancelled'; n_msg := coalesce(nullif(trim(p_reason), ''), 'The salon cancelled this appointment.'); n_type := 'alert';
  elsif p_action = 'assign' then
    if appt.status <> 'Pending' then raise exception 'Barber cannot be changed after an appointment is confirmed or rescheduled.'; end if;
    if appt.employee_id is not null then raise exception 'Customer selected a specific barber. You cannot change the barber.'; end if;
    if p_employee_id is null or not exists (select 1 from public.employee e where e.employee_id = p_employee_id and e.salon_id = appt.salon_id and e.status = 'Active') then
      raise exception 'Please assign an active barber from your salon.';
    end if;
    update public.appointment set employee_id = p_employee_id where appointment_id = p_appointment_id;
    n_title := 'Barber Assigned'; n_msg := 'A barber has been assigned to your appointment.'; n_type := 'success';
  elsif p_action = 'queue' then
    if p_queue_status not in ('Waiting', 'Arrived', 'In Service', 'Completed') then
      raise exception 'Invalid queue status.';
    end if;
    select coalesce(max(queue_position), 0) + 1 into v_pos
    from public.appointment where salon_id = appt.salon_id and appointment_date = appt.appointment_date;
    update public.appointment
    set status = case p_queue_status when 'In Service' then 'In Service' when 'Completed' then 'Completed' else status end,
        queue_position = coalesce(queue_position, v_pos),
        queue_status = p_queue_status,
        estimated_wait_min = case when p_queue_status = 'Completed' then 0 else coalesce(estimated_wait_min, 0) end
    where appointment_id = p_appointment_id;
    n_title := 'Queue Updated'; n_msg := format('Your status is now: %s.', p_queue_status);
  else
    raise exception 'Unsupported action.';
  end if;

  perform public.notify('customer', appt.customer_id, n_title, n_msg, n_type, p_appointment_id);
end;
$$;

create or replace function public.cancel_own_appointment(p_appointment_id varchar)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_cid varchar := public.current_customer_id(); appt public.appointment%rowtype;
begin
  select * into appt from public.appointment where appointment_id = p_appointment_id for update;
  if not found or appt.customer_id <> v_cid then raise exception 'Access denied.'; end if;
  if appt.status in ('Confirmed', 'In Service') then
    raise exception 'Confirmed appointments cannot be cancelled online. Please call the salon directly for an emergency cancellation.';
  end if;
  if appt.status not in ('Pending', 'Rescheduled') then
    raise exception 'This appointment can no longer be cancelled.';
  end if;
  update public.appointment
  set status = 'Cancelled',
      status_note = 'Cancelled by customer',
      queue_status = case when queue_position is not null then 'Completed' else null end,
      estimated_wait_min = case when queue_position is not null then 0 else null end,
      proposed_date = null, proposed_start_time = null, proposed_end_time = null
  where appointment_id = p_appointment_id;
  perform public.notify('manager', appt.salon_id, 'Customer Cancelled', format('A booking on %s was cancelled.', appt.appointment_date), 'warning', p_appointment_id);
end;
$$;

create or replace function public.propose_reschedule(p_appointment_id varchar, p_proposed_date date, p_proposed_start_time time)
returns public.appointment language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  appt public.appointment%rowtype;
  dur integer;
  v_end time;
  updated_appt public.appointment%rowtype;
begin
  if p_proposed_date < v_today then raise exception 'Proposed date cannot be in the past.'; end if;
  select * into appt from public.appointment where appointment_id = p_appointment_id for update;
  if not found or not public.can_manage_salon(appt.salon_id) then raise exception 'Access denied.'; end if;
  if appt.status not in ('Pending', 'Rescheduled') then
    raise exception 'Only pending or rescheduled bookings can receive a counter-offer.';
  end if;
  select coalesce(sum(s.duration_min), 30) into dur
  from public.appointment_service aps join public.service s on s.service_id = aps.service_id
  where aps.appointment_id = p_appointment_id;
  v_end := p_proposed_start_time + make_interval(mins => greatest(5, dur));
  if appt.employee_id is not null and exists (
    select 1 from public.appointment a
    where a.employee_id = appt.employee_id and a.appointment_id <> appt.appointment_id
      and a.appointment_date = p_proposed_date and a.status in ('Confirmed', 'In Service')
      and a.start_time < v_end and a.end_time > p_proposed_start_time
  ) then
    raise exception 'The assigned barber already has a confirmed booking at that proposed time.';
  end if;
  update public.appointment
  set status = 'Rescheduled',
      status_note = format('Counter-offer sent for %s at %s', p_proposed_date, to_char(p_proposed_start_time, 'HH12:MI AM')),
      proposed_date = p_proposed_date,
      proposed_start_time = p_proposed_start_time,
      proposed_end_time = v_end,
      queue_status = case when queue_position is not null then 'Completed' else null end,
      estimated_wait_min = case when queue_position is not null then 0 else null end
  where appointment_id = p_appointment_id
  returning * into updated_appt;
  perform public.notify('customer', appt.customer_id, 'Booking Rescheduled', format('A new time was proposed: %s at %s.', p_proposed_date, to_char(p_proposed_start_time, 'HH12:MI AM')), 'warning', p_appointment_id);
  return updated_appt;
end;
$$;

create or replace function public.respond_reschedule_offer(p_appointment_id varchar, p_accept boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_cid varchar := public.current_customer_id();
  appt public.appointment%rowtype;
  v_emp varchar(20);
  v_avg_slot smallint;
  v_pos integer;
begin
  select * into appt from public.appointment where appointment_id = p_appointment_id for update;
  if not found or appt.status <> 'Rescheduled' or appt.proposed_date is null or appt.customer_id <> v_cid then
    raise exception 'Invalid reschedule offer.';
  end if;
  if p_accept then
    perform pg_advisory_xact_lock(hashtext(appt.salon_id), hashtext(appt.proposed_date::text));
    if appt.employee_id is not null then
      if exists (
        select 1 from public.appointment a
        where a.employee_id = appt.employee_id and a.appointment_id <> appt.appointment_id
          and a.appointment_date = appt.proposed_date and a.status in ('Confirmed', 'In Service')
          and a.start_time < appt.proposed_end_time and a.end_time > appt.proposed_start_time
      ) then
        raise exception 'Your selected barber is no longer available at the proposed time.';
      end if;
      v_emp := appt.employee_id;
    else
      select e.employee_id into v_emp from public.employee e where e.salon_id = appt.salon_id and e.status = 'Active'
        and not exists (
          select 1 from public.appointment a
          where a.employee_id = e.employee_id and a.appointment_id <> appt.appointment_id
            and a.appointment_date = appt.proposed_date and a.status in ('Confirmed', 'In Service')
            and a.start_time < appt.proposed_end_time and a.end_time > appt.proposed_start_time
        )
      order by e.employee_id limit 1;
      if v_emp is null then raise exception 'No barber is available at the proposed time anymore.'; end if;
    end if;
    select avg_slot_time_min into v_avg_slot from public.salon where salon_id = appt.salon_id;
    select coalesce(max(queue_position), 0) + 1 into v_pos
    from public.appointment where salon_id = appt.salon_id and appointment_date = appt.proposed_date;
    update public.appointment
    set appointment_date = proposed_date,
        start_time = proposed_start_time,
        end_time = proposed_end_time,
        proposed_date = null, proposed_start_time = null, proposed_end_time = null,
        employee_id = v_emp,
        status = 'Confirmed',
        status_note = 'Customer accepted rescheduled time',
        queue_position = case when appointment_date = proposed_date and queue_position is not null then queue_position else v_pos end,
        queue_status = 'Waiting',
        estimated_wait_min = greatest(0, (v_pos - 1) * coalesce(v_avg_slot, 20))
    where appointment_id = appt.appointment_id;
  else
    update public.appointment
    set status = 'Cancelled',
        status_note = 'Customer declined rescheduled time',
        proposed_date = null, proposed_start_time = null, proposed_end_time = null,
        queue_status = case when queue_position is not null then 'Completed' else null end,
        estimated_wait_min = case when queue_position is not null then 0 else null end
    where appointment_id = appt.appointment_id;
  end if;
  perform public.notify(
    'manager',
    appt.salon_id,
    case when p_accept then 'Reschedule Accepted' else 'Reschedule Declined' end,
    format('Customer %s the rescheduled time on %s.', case when p_accept then 'accepted' else 'declined' end, coalesce(appt.proposed_date, appt.appointment_date)),
    case when p_accept then 'success' else 'alert' end,
    appt.appointment_id
  );
end;
$$;

create or replace function public.save_salon_setup(
  p_salon_id varchar default null,
  p_manager_name varchar default null,
  p_manager_contact varchar default null,
  p_salon_name varchar default '',
  p_salon_address text default '',
  p_area varchar default 'Sylhet',
  p_salon_description text default '',
  p_opening_time time default '09:00',
  p_closing_time time default '22:00',
  p_avg_slot_time_min smallint default 20,
  p_salon_logo_url text default null,
  p_publish boolean default true
)
returns public.salon language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed boolean;
  v_contact text;
  v_logo text := nullif(trim(coalesce(p_salon_logo_url, '')), '');
  v_salon public.salon%rowtype;
  v_tid varchar(20);
begin
  if v_uid is null then raise exception 'Sign in first.'; end if;
  if v_logo is not null and v_logo like 'data:%' then raise exception 'Please upload your salon photo using the photo uploader.'; end if;
  select lower(nullif(email, '')), (email_confirmed_at is not null) into v_email, v_confirmed from auth.users where id = v_uid;
  if nullif(trim(p_salon_name), '') is null or nullif(trim(p_salon_address), '') is null or p_closing_time <= p_opening_time then
    raise exception 'Invalid salon name, address, or hours.';
  end if;
  if nullif(trim(p_manager_contact), '') is not null then
    v_contact := public.normalize_bd_phone(p_manager_contact);
    if v_contact !~ '^\+8801[3-9][0-9]{8}$' then raise exception 'Enter a valid Bangladesh phone number.'; end if;
  end if;

  select salon_id into v_tid from public.salon
  where (p_salon_id is null or salon_id = p_salon_id)
    and (manager_auth_user_id = v_uid or (v_confirmed and manager_auth_user_id is null and lower(manager_email) = v_email))
  limit 1;

  if v_tid is null then
    if v_contact is null then raise exception 'Manager phone number is required.'; end if;
    v_tid := public.gen_id('SAL-');
    insert into public.salon (
      salon_id, manager_auth_user_id, manager_name, manager_contact, manager_email,
      salon_name, salon_address, area, salon_logo_url, salon_description,
      opening_time, closing_time, avg_slot_time_min, account_status
    ) values (
      v_tid, v_uid, coalesce(nullif(trim(p_manager_name), ''), split_part(coalesce(v_email, 'Manager'), '@', 1)),
      v_contact, v_email, trim(p_salon_name), trim(p_salon_address),
      coalesce(nullif(trim(p_area), ''), 'Sylhet'), v_logo,
      coalesce(trim(p_salon_description), ''), p_opening_time, p_closing_time,
      greatest(1, coalesce(p_avg_slot_time_min, 20)),
      case when p_publish then 'Active' else 'Draft' end
    ) returning * into v_salon;
  else
    update public.salon
    set manager_auth_user_id = v_uid,
        manager_name = coalesce(nullif(trim(p_manager_name), ''), manager_name),
        manager_contact = coalesce(v_contact, manager_contact),
        salon_name = trim(p_salon_name),
        salon_address = trim(p_salon_address),
        area = coalesce(nullif(trim(p_area), ''), 'Sylhet'),
        salon_description = coalesce(trim(p_salon_description), salon_description),
        opening_time = p_opening_time,
        closing_time = p_closing_time,
        avg_slot_time_min = greatest(1, coalesce(p_avg_slot_time_min, 20)),
        salon_logo_url = coalesce(v_logo, salon_logo_url),
        account_status = case when p_publish then 'Active' else 'Draft' end
    where salon_id = v_tid
    returning * into v_salon;
  end if;
  return v_salon;
end;
$$;

create or replace function public.submit_appointment_review(
  p_appointment_id varchar, p_rating smallint
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_cid varchar := public.current_customer_id(); appt public.appointment%rowtype;
begin
  if v_cid is null or p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Invalid rating.'; end if;
  select * into appt from public.appointment where appointment_id = p_appointment_id for update;
  if not found or appt.customer_id <> v_cid or appt.status <> 'Completed' or appt.customer_rating is not null then
    raise exception 'Appointment cannot be rated.';
  end if;
  update public.appointment
  set customer_rating = p_rating
  where appointment_id = p_appointment_id;

  if appt.employee_id is not null then
    update public.employee e
    set review_count = stats.cnt,
        rating = stats.avg_rating
    from (
      select count(*)::integer as cnt, coalesce(round(avg(customer_rating)::numeric, 1), 0) as avg_rating
      from public.appointment
      where employee_id = appt.employee_id and customer_rating is not null
    ) stats
    where e.employee_id = appt.employee_id;
  end if;

  update public.salon s
  set review_count = stats.cnt,
      rating = stats.avg_rating
  from (
    select count(*)::integer as cnt, coalesce(round(avg(customer_rating)::numeric, 1), 0) as avg_rating
    from public.appointment
    where salon_id = appt.salon_id and customer_rating is not null
  ) stats
  where s.salon_id = appt.salon_id;
end;
$$;

create or replace function public.register_push_token(p_token text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := (select auth.uid());
  v_cid varchar(20);
  v_sid varchar(20);
  v_role varchar(10);
  v_recipient varchar(20);
begin
  if v_uid is null then raise exception 'Sign in first.'; end if;
  if p_token is null or p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$' then
    raise exception 'Invalid Expo push token.';
  end if;

  v_cid := public.current_customer_id();
  if v_cid is not null then
    v_role := 'customer';
    v_recipient := v_cid;
  else
    select salon_id into v_sid from public.salon where manager_auth_user_id = v_uid limit 1;
    if v_sid is null then raise exception 'No customer or manager profile found.'; end if;
    v_role := 'manager';
    v_recipient := v_sid;
  end if;

  insert into public.push_token (token, recipient_role, recipient_id, updated_at)
  values (p_token, v_role, v_recipient, now())
  on conflict (token) do update set
    recipient_role = excluded.recipient_role,
    recipient_id = excluded.recipient_id,
    updated_at = now();
end;
$$;

create or replace function public.remove_push_token(p_token text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := (select auth.uid());
  v_cid varchar(20);
  v_sid varchar(20);
begin
  if v_uid is null or p_token is null then return; end if;
  v_cid := public.current_customer_id();
  if v_cid is not null then
    delete from public.push_token
    where token = p_token and recipient_role = 'customer' and recipient_id = v_cid;
    return;
  end if;
  select salon_id into v_sid from public.salon where manager_auth_user_id = v_uid limit 1;
  if v_sid is not null then
    delete from public.push_token
    where token = p_token and recipient_role = 'manager' and recipient_id = v_sid;
  end if;
end;
$$;

do $$
declare fn text;
begin
  for fn in select oid::regprocedure::text from pg_proc where pronamespace = 'public'::regnamespace and proname in (
    'get_managed_customer_summaries','get_my_queue_ahead','create_appointment_request','manage_appointment',
    'cancel_own_appointment','propose_reschedule','respond_reschedule_offer','save_salon_setup','submit_appointment_review',
    'register_push_token','remove_push_token'
  ) loop
    execute format('revoke all on function %s from public, anon; grant execute on function %s to authenticated;', fn, fn);
  end loop;
end $$;
grant execute on function public.get_salon_busy_slots(varchar, date), public.get_salon_queue_counts() to anon, authenticated;
