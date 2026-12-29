import type { Appointment } from '@/types/database';
import { getSupabase, must, rpc, unwrapOne } from './client';
import {
  APPOINTMENT_SELECT,
  normalizeAppointment,
  type RawAppointmentRow,
} from './catalog';
import { fetchNotifications } from './notifications';

export async function fetchCustomerBookings(customerId: string) {
  const sb = getSupabase();
  const [appts, notifications, queueAheadRows] = await Promise.all([
    must(
      sb
        .from('appointment')
        .select(APPOINTMENT_SELECT)
        .eq('customer_id', customerId)
        .order('appointment_date', { ascending: false })
        .order('start_time', { ascending: false }),
    ),
    fetchNotifications('customer', customerId),
    rpc<Array<{ appointment_id: string; ahead_count: number }>>(
      'get_my_queue_ahead',
    ).catch(() => []),
  ]);

  const aheadMap = new Map<string, number>(
    (queueAheadRows ?? []).map((r) => [
      r.appointment_id,
      Number(r.ahead_count ?? 0),
    ]),
  );
  const appointments = (appts as unknown as RawAppointmentRow[]).map((row) => ({
    ...normalizeAppointment(row),
    queue_ahead: aheadMap.get(row.appointment_id) ?? 0,
  }));
  const salonIds = [...new Set(appointments.map((a) => a.salon_id))];
  const bookingSalonContacts: Record<string, string> = {};

  if (salonIds.length) {
    const { data, error } = await sb
      .from('salon')
      .select('salon_id,manager_contact')
      .in('salon_id', salonIds);
    if (!error && data) {
      for (const row of data as Array<{
        salon_id: string;
        manager_contact: string;
      }>) {
        if (row.manager_contact)
          bookingSalonContacts[row.salon_id] = row.manager_contact;
      }
    }
  }

  return {
    appointments,
    notifications,
    bookingSalonContacts,
  };
}

export async function createBooking(input: {
  salon_id: string;
  service_ids: string[];
  appointment_date: string;
  start_time: string;
  employee_id?: string | null;
}): Promise<Appointment> {
  const res = await rpc<Appointment | Appointment[]>(
    'create_appointment_request',
    {
      p_salon_id: input.salon_id,
      p_service_ids: input.service_ids,
      p_appointment_date: input.appointment_date,
      p_start_time: input.start_time,
      p_employee_id: input.employee_id ?? null,
    },
  );
  return normalizeAppointment(unwrapOne(res, 'Booking was not created.'));
}

export const cancelBooking = (id: string) =>
  rpc<void>('cancel_own_appointment', { p_appointment_id: id });

export const respondReschedule = (appointmentId: string, accept: boolean) =>
  rpc<void>('respond_reschedule_offer', {
    p_appointment_id: appointmentId,
    p_accept: accept,
  });

export const submitReview = (appointmentId: string, rating: number) =>
  rpc<void>('submit_appointment_review', {
    p_appointment_id: appointmentId,
    p_rating: rating,
  });
