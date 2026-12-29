export type CustomerStatus = 'Active' | 'Inactive' | 'Locked';
export type SalonStatus = 'Active' | 'Inactive' | 'Draft';
export type EmployeeStatus = 'Active' | 'Inactive';
export type ServiceStatus = 'Active' | 'Inactive';

export type AppointmentStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Rejected'
  | 'Rescheduled'
  | 'Cancelled'
  | 'In Service'
  | 'Completed';

export type QueueStatus = 'Waiting' | 'Arrived' | 'In Service' | 'Completed';

export type ServiceCategory =
  | 'Haircut & Styling'
  | 'Beard & Shave'
  | 'Hair Color & Henna'
  | 'Facial & Skin Care'
  | 'Massage & Wash';

export interface ServiceCategoryItem {
  category_id: string;
  name: string;
  parent_group: ServiceCategory;
  image_path: string;
  sort_order: number;
}

export interface Customer {
  customer_id: string;
  full_name: string;
  phone_number: string;
  age: number;
  email: string;
  registration_date: string;
  account_status: CustomerStatus;
}

export type ManagerCustomerSummary = Pick<
  Customer,
  'customer_id' | 'full_name' | 'phone_number'
>;

export interface Salon {
  salon_id: string;
  manager_name: string;
  manager_contact: string;
  manager_email?: string;
  salon_name: string;
  salon_address: string;
  area: string;
  salon_logo_url?: string;
  salon_description?: string;
  opening_time: string; // HH:mm
  closing_time: string; // HH:mm
  avg_slot_time_min: number;
  closed_weekdays?: number[]; // 0 = Sun ... 6 = Sat
  registration_date: string;
  account_status: SalonStatus;
  rating: number;
  review_count: number;
  badge?: string;
}

export interface Employee {
  employee_id: string;
  salon_id: string;
  full_name: string;
  contact_number?: string;
  specialty?: string;
  status: EmployeeStatus;
  rating: number;
  review_count: number;
}

export interface Service {
  service_id: string;
  salon_id: string;
  service_name: string;
  description?: string;
  category_id: string;
  category: ServiceCategory;
  image_url: string;
  price: number;
  duration_min: number;
  status: ServiceStatus;
}

export interface Appointment {
  appointment_id: string;
  customer_id: string;
  salon_id: string;
  employee_id: string | null;
  appointment_date: string; // YYYY-MM-DD
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  total_price: number;
  status: AppointmentStatus;
  request_date: string;
  status_note?: string;
  customer_rating?: number | null;
  queue_position?: number | null;
  queue_status?: QueueStatus | null;
  estimated_wait_min?: number | null;
  queue_ahead?: number;
  proposed_date?: string | null;
  proposed_start_time?: string | null;
  proposed_end_time?: string | null;
  service_ids?: string[];
}

export interface AppNotification {
  id: string;
  recipient_role: 'customer' | 'manager';
  recipient_id: string; // customer_id or salon_id
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'alert';
  created_at: string;
  read: boolean;
  appointment_id?: string;
}

export type ActiveSession =
  | { role: 'guest' }
  | {
      role: 'customer';
      customer_id: string;
      auth_source?: 'supabase';
      profile?: Customer;
    }
  | {
      role: 'manager';
      salon_id: string;
      manager_contact: string;
      auth_source?: 'supabase';
      profile?: Salon;
    };

export interface TimeSlotOption {
  start_time: string;
  end_time: string;
  available: boolean;
  available_barbers: number;
  reason?: string;
}
