import type {
  Appointment,
  Employee,
  Salon,
  Service,
  ServiceCategory,
  ServiceCategoryItem,
} from '@/types/database';
import { getSupabase, must, rpc, trimTime } from './client';

export const DEFAULT_CATEGORY_ID = 'haircut-normal';

export const SERVICE_SELECT =
  'service_id,salon_id,service_name,description,category_id,price,duration_min,status,categories(name,parent_group,image_path)';

export const APPOINTMENT_SELECT = '*,appointment_service(service_id)';

const PUBLIC_SALON_SELECT =
  'salon_id,salon_name,salon_address,area,salon_logo_url,salon_description,opening_time,closing_time,avg_slot_time_min,closed_weekdays,registration_date,account_status,rating,review_count,badge';

/** Fallback copy of `public.categories` (image_path maps to `category-images` bucket). */
const FALLBACK_ROWS: Array<[string, string, ServiceCategory, string]> = [
  [
    'haircut-normal',
    'Haircut & Styling',
    'Haircut & Styling',
    'haircut-styling.jpg',
  ],
  [
    'fade-design',
    'Fade & Design Cut',
    'Haircut & Styling',
    'fade-design-cut.jpg',
  ],
  ['kids-haircut', 'Kids Haircut', 'Haircut & Styling', 'kids-haircut.jpg'],
  ['hair-styling', 'Hair Styling', 'Haircut & Styling', 'hair-styling.jpg'],
  [
    'hair-treatment',
    'Hair Spa & Treatment',
    'Haircut & Styling',
    'hair-spa-treatment.jpg',
  ],
  ['beard-trim', 'Beard & Shave', 'Beard & Shave', 'beard-shave.jpg'],
  ['classic-shave', 'Classic Shave', 'Beard & Shave', 'classic-shave.jpg'],
  [
    'hot-towel-shave',
    'Hot Towel Shave',
    'Beard & Shave',
    'hot-towel-shave.jpg',
  ],
  [
    'hair-color',
    'Hair Color & Henna',
    'Hair Color & Henna',
    'hair-color-henna.jpg',
  ],
  ['henna-mehedi', 'Henna & Mehedi', 'Hair Color & Henna', 'henna-mehedi.jpg'],
  ['beard-color', 'Beard Color', 'Hair Color & Henna', 'beard-color.jpg'],
  [
    'facial-cleanup',
    'Facial & Skin Care',
    'Facial & Skin Care',
    'facial-skin-care.jpg',
  ],
  [
    'face-mask',
    'Black Mask & Detox',
    'Facial & Skin Care',
    'black-mask-detox.jpg',
  ],
  [
    'head-massage',
    'Head & Oil Massage',
    'Massage & Wash',
    'head-oil-massage.jpg',
  ],
  ['hair-wash', 'Hair Wash & Rinse', 'Massage & Wash', 'hair-wash-rinse.jpg'],
];

export const BASE_CATEGORIES: ServiceCategoryItem[] = FALLBACK_ROWS.map(
  ([category_id, name, parent_group, image_path], idx) => ({
    category_id,
    name,
    parent_group,
    image_path,
    sort_order: idx + 1,
  }),
);

export function resolveCategory(
  categories: ServiceCategoryItem[],
  categoryId?: string | null,
  fallbackGroup?: ServiceCategory,
): ServiceCategoryItem {
  const pool = categories.length ? categories : BASE_CATEGORIES;
  return (
    (categoryId && pool.find((c) => c.category_id === categoryId)) ||
    (fallbackGroup && pool.find((c) => c.parent_group === fallbackGroup)) ||
    pool[0] ||
    BASE_CATEGORIES[0]
  );
}

export type RawServiceRow = Omit<Service, 'category' | 'image_url'> & {
  categories?: {
    name: string;
    parent_group: ServiceCategory;
    image_path: string;
  } | null;
};

export const normalizeSalon = (s: Salon): Salon => ({
  ...s,
  opening_time: trimTime(s.opening_time, '09:00'),
  closing_time: trimTime(s.closing_time, '22:00'),
  rating: Number(s.rating ?? 0),
});

export const normalizeEmployee = (e: Employee): Employee => ({
  ...e,
  rating: Number(e.rating ?? 0),
  review_count: Number(e.review_count ?? 0),
});

export const normalizeService = ({
  categories,
  ...rest
}: RawServiceRow): Service => ({
  ...rest,
  category: categories?.parent_group ?? 'Haircut & Styling',
  image_url: categories?.image_path ?? '',
  price: Number(rest.price),
});

export type RawAppointmentRow = Omit<Appointment, 'service_ids'> & {
  appointment_service?: Array<{ service_id: string }> | null;
};

export const normalizeAppointment = ({
  appointment_service,
  ...a
}: RawAppointmentRow): Appointment => ({
  ...a,
  start_time: trimTime(a.start_time),
  end_time: trimTime(a.end_time),
  proposed_start_time: a.proposed_start_time
    ? trimTime(a.proposed_start_time)
    : null,
  proposed_end_time: a.proposed_end_time ? trimTime(a.proposed_end_time) : null,
  total_price: Number(a.total_price),
  service_ids: (appointment_service ?? []).map((s) => s.service_id),
});

export async function fetchPublicCatalog() {
  const sb = getSupabase();
  const [salons, employees, services, categoriesRes, queueCountsRes] =
    await Promise.all([
      must(
        sb
          .from('salon')
          .select(PUBLIC_SALON_SELECT)
          .eq('account_status', 'Active')
          .order('salon_name'),
      ),
      must(
        sb
          .from('employee')
          .select(
            'employee_id,salon_id,full_name,specialty,status,rating,review_count',
          )
          .eq('status', 'Active')
          .order('full_name'),
      ),
      must(
        sb
          .from('service')
          .select(SERVICE_SELECT)
          .eq('status', 'Active')
          .order('service_name'),
      ),
      sb
        .from('categories')
        .select('category_id,name,parent_group,image_path,sort_order')
        .order('sort_order'),
      rpc<Array<{ salon_id: string; active_count: number }>>(
        'get_salon_queue_counts',
      ).catch(() => []),
    ]);
  const salonQueueCounts: Record<string, number> = {};
  for (const row of queueCountsRes ?? []) {
    salonQueueCounts[row.salon_id] = Number(row.active_count ?? 0);
  }
  return {
    salons: (salons as Salon[]).map((r) =>
      normalizeSalon({ ...r, manager_name: '', manager_contact: '' }),
    ),
    employees: (employees as Employee[]).map(normalizeEmployee),
    services: (services as unknown as RawServiceRow[]).map(normalizeService),
    serviceCategories:
      !categoriesRes.error && categoriesRes.data?.length
        ? (categoriesRes.data as ServiceCategoryItem[])
        : BASE_CATEGORIES,
    salonQueueCounts,
  };
}

export async function fetchSalonBusySlots(salonId: string, date: string) {
  const rows = await rpc<
    Array<{
      appointment_date: string;
      start_time: string;
      end_time: string;
      employee_id: string | null;
    }>
  >('get_salon_busy_slots', { p_salon_id: salonId, p_date: date });
  return (rows ?? []).map((r) => ({
    ...r,
    start_time: trimTime(r.start_time),
    end_time: trimTime(r.end_time),
  }));
}
