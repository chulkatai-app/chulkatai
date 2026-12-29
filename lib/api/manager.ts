import type {
  Appointment,
  Employee,
  ManagerCustomerSummary,
  QueueStatus,
  Salon,
  Service,
} from '@/types/database';
import { getSupabase, must, rpc, uid, unwrapOne } from './client';
import {
  APPOINTMENT_SELECT,
  DEFAULT_CATEGORY_ID,
  normalizeAppointment,
  normalizeEmployee,
  normalizeSalon,
  normalizeService,
  SERVICE_SELECT,
  type RawAppointmentRow,
  type RawServiceRow,
} from './catalog';
import { fetchNotifications } from './notifications';

export type SalonSetupPayload = {
  salon_id?: string;
  manager_name?: string;
  manager_contact?: string;
  salon_name: string;
  salon_address: string;
  area: string;
  salon_description: string;
  opening_time: string;
  closing_time: string;
  avg_slot_time_min: number;
  salon_logo_url?: string;
  publish: boolean;
};

export async function fetchManagerData(salonId: string) {
  if (!salonId) {
    return {
      managerCustomers: [] as ManagerCustomerSummary[],
      appointments: [] as Appointment[],
      employees: [] as Employee[],
      services: [] as Service[],
      notifications: [],
    };
  }
  const sb = getSupabase();
  const [appts, employees, services, notifications, customers] =
    await Promise.all([
      must(
        sb
          .from('appointment')
          .select(APPOINTMENT_SELECT)
          .eq('salon_id', salonId)
          .order('appointment_date')
          .order('start_time'),
      ),
      must(
        sb
          .from('employee')
          .select('*')
          .eq('salon_id', salonId)
          .order('full_name'),
      ),
      must(
        sb
          .from('service')
          .select(SERVICE_SELECT)
          .eq('salon_id', salonId)
          .order('service_name'),
      ),
      fetchNotifications('manager', salonId),
      rpc<ManagerCustomerSummary[]>('get_managed_customer_summaries'),
    ]);
  return {
    managerCustomers: customers ?? [],
    appointments: (appts as unknown as RawAppointmentRow[]).map(
      normalizeAppointment,
    ),
    employees: (employees as Employee[]).map(normalizeEmployee),
    services: (services as unknown as RawServiceRow[]).map(normalizeService),
    notifications,
  };
}

export const manageAppointment = (input: {
  action: 'confirm' | 'reject' | 'cancel' | 'assign' | 'queue';
  appointment_id: string;
  employee_id?: string;
  queue_status?: QueueStatus;
  reason?: string;
}) =>
  rpc<void>('manage_appointment', {
    p_action: input.action,
    p_appointment_id: input.appointment_id,
    p_employee_id: input.employee_id ?? null,
    p_queue_status: input.queue_status ?? null,
    p_reason: input.reason ?? null,
  });

export const proposeReschedule = (
  appointmentId: string,
  date: string,
  startTime: string,
) =>
  rpc<void>('propose_reschedule', {
    p_appointment_id: appointmentId,
    p_proposed_date: date,
    p_proposed_start_time: startTime,
  });

export async function saveSalonSetup(payload: SalonSetupPayload) {
  if (payload.salon_logo_url?.startsWith('data:')) {
    throw new Error('Please upload your salon photo using the photo uploader.');
  }
  const res = await rpc<Salon | Salon[]>('save_salon_setup', {
    p_salon_id: payload.salon_id || null,
    p_manager_name: payload.manager_name || null,
    p_manager_contact: payload.manager_contact || null,
    p_salon_name: payload.salon_name.trim(),
    p_salon_address: payload.salon_address.trim(),
    p_area: payload.area.trim() || 'City Center',
    p_salon_description: payload.salon_description.trim(),
    p_opening_time: payload.opening_time,
    p_closing_time: payload.closing_time,
    p_avg_slot_time_min: payload.avg_slot_time_min,
    p_salon_logo_url: payload.salon_logo_url || null,
    p_publish: payload.publish,
  });
  return normalizeSalon(
    unwrapOne(res, 'Salon setup did not return a salon record.'),
  );
}

export async function addEmployee(
  salonId: string,
  input: { full_name: string; contact_number?: string; specialty?: string },
) {
  if (!input.full_name.trim()) throw new Error('Barber full name is required.');
  await must(
    getSupabase()
      .from('employee')
      .insert({
        employee_id: uid('EMP'),
        salon_id: salonId,
        full_name: input.full_name.trim(),
        contact_number: input.contact_number?.trim() || null,
        specialty: input.specialty?.trim() || 'General Barber',
        status: 'Active',
      }),
  );
}

export const toggleEmployeeStatus = (employee: Employee) =>
  must(
    getSupabase()
      .from('employee')
      .update({ status: employee.status === 'Active' ? 'Inactive' : 'Active' })
      .eq('employee_id', employee.employee_id),
  );

export async function saveService(
  salonId: string,
  service: Partial<Service> & { service_name: string },
) {
  if (!service.service_name.trim())
    throw new Error('Service name is required.');
  if ((service.price ?? 0) < 0 || (service.duration_min ?? 0) <= 0) {
    throw new Error('Price must be ≥ 0 and duration > 0.');
  }
  const row = {
    service_name: service.service_name.trim(),
    description: service.description?.trim() || null,
    category_id: service.category_id || DEFAULT_CATEGORY_ID,
    price: service.price ?? 0,
    duration_min: service.duration_min ?? 20,
    status: service.status ?? 'Active',
  };
  const sb = getSupabase();
  await must(
    service.service_id
      ? sb.from('service').update(row).eq('service_id', service.service_id)
      : sb
          .from('service')
          .insert({ ...row, service_id: uid('SRV'), salon_id: salonId }),
  );
}
