import type {
  Appointment,
  Employee,
  Salon,
  TimeSlotOption,
} from '../types/database';

const MAX_BOOKING_DAYS_AHEAD = 2;
const SMART_SLOT_LIMIT = 6;

const pad2 = (n: number) => String(n).padStart(2, '0');
const parseISODate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const formatISODate = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const currentMinutesOfDay = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};
const isDateInWindow = (date: string) => {
  const today = getTodayISO();
  return date >= today && date <= addDaysISO(today, MAX_BOOKING_DAYS_AHEAD);
};
const formatRange = (start: string, end: string) =>
  `${formatTime12h(start)} – ${formatTime12h(end)}`;

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMin: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(totalMin)));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

export function formatTime12h(hhmm: string): string {
  const [hRaw, m] = hhmm.split(':').map(Number);
  return `${hRaw % 12 || 12}:${pad2(m)} ${hRaw >= 12 ? 'PM' : 'AM'}`;
}

export const getTodayISO = () => formatISODate(new Date());

export function addDaysISO(baseIso: string, offsetDays: number): string {
  const dt = parseISODate(baseIso);
  dt.setDate(dt.getDate() + offsetDays);
  return formatISODate(dt);
}

export function formatReadableDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function getAllowedBookingDates(): Array<{
  iso: string;
  label: string;
  sublabel: string;
}> {
  const today = getTodayISO();
  return Array.from({ length: MAX_BOOKING_DAYS_AHEAD + 1 }, (_, offset) => {
    const iso = addDaysISO(today, offset);
    const sublabel = formatReadableDate(iso);
    return {
      iso,
      label:
        offset === 0
          ? 'Today'
          : offset === 1
            ? 'Tomorrow'
            : sublabel.split(',')[0],
      sublabel,
    };
  });
}

export function isSalonClosedOnDate(salon: Salon, dateIso: string): boolean {
  return Boolean(
    salon.closed_weekdays?.includes(parseISODate(dateIso).getDay()),
  );
}

export interface SlotConflictResult {
  valid: boolean;
  reason?: string;
  conflictRange?: string;
  availableBarbers: number;
}

const invalid = (
  reason: string,
  conflictRange?: string,
): SlotConflictResult => ({
  valid: false,
  availableBarbers: 0,
  reason,
  ...(conflictRange ? { conflictRange } : {}),
});

/**
 * Checks whether a start time is within the 2-day booking window, in the future
 * (for today), inside salon working hours, and free of overlapping bookings.
 */
export function checkSlotConflict(params: {
  salon: Salon;
  date: string;
  startTime: string;
  durationMin: number;
  employees: Employee[];
  appointments: Appointment[];
  employeeId?: string | null;
}): SlotConflictResult {
  const {
    salon,
    date,
    startTime,
    durationMin,
    employees,
    appointments,
    employeeId,
  } = params;

  if (!isDateInWindow(date)) {
    return invalid('Bookings are only allowed from today up to 2 days ahead.');
  }
  if (isSalonClosedOnDate(salon, date)) {
    return invalid('Salon is closed on this day.');
  }

  const startMin = timeToMinutes(startTime);
  const endMin = startMin + Math.max(5, durationMin);
  const openMin = timeToMinutes(salon.opening_time);
  const closeMin = timeToMinutes(salon.closing_time);

  if (date === getTodayISO() && startMin < currentMinutesOfDay()) {
    return invalid(
      'Selected time has already passed. Please choose a future time.',
    );
  }
  if (endMin >= 1440 || startMin < openMin || endMin > closeMin) {
    return invalid(
      `Please pick a time within salon hours (${formatRange(salon.opening_time, salon.closing_time)}).`,
    );
  }

  const activeBarbers = employees.filter(
    (e) => e.salon_id === salon.salon_id && e.status === 'Active',
  );
  const totalCapacity = Math.max(1, activeBarbers.length);

  const overlapping = appointments.filter(
    (a) =>
      a.salon_id === salon.salon_id &&
      a.appointment_date === date &&
      ['Confirmed', 'In Service', 'Pending'].includes(a.status) &&
      startMin < timeToMinutes(a.end_time) &&
      endMin > timeToMinutes(a.start_time),
  );

  if (employeeId) {
    const conflict = overlapping.find((a) => a.employee_id === employeeId);
    if (conflict) {
      const range = formatRange(conflict.start_time, conflict.end_time);
      return invalid(
        `This time overlaps with an existing booking for the selected barber (${range}). Please change the time or pick Any barber.`,
        range,
      );
    }
  }

  const busyAssigned = new Set(
    overlapping.map((a) => a.employee_id).filter(Boolean),
  ).size;
  const unassigned = overlapping.filter((a) => !a.employee_id).length;
  const freeBarbers = Math.max(0, totalCapacity - (busyAssigned + unassigned));

  if (freeBarbers === 0) {
    const first = overlapping[0];
    const range = first
      ? formatRange(first.start_time, first.end_time)
      : formatRange(startTime, minutesToTime(endMin));
    return invalid(
      `This time overlaps with an existing salon booking (${range}). Please change the time before placing your order.`,
      range,
    );
  }

  return { valid: true, availableBarbers: freeBarbers };
}

/**
 * Returns the next `maxSlots` (default 6) upcoming available slots starting from
 * now (for Today) or opening time (for future days), spaced by avg slot duration.
 */
export function calculateAvailableSlots(params: {
  salon: Salon;
  date: string;
  durationMin: number;
  employees: Employee[];
  appointments: Appointment[];
  employeeId?: string | null;
  maxSlots?: number;
}): TimeSlotOption[] {
  const {
    salon,
    date,
    durationMin,
    employees,
    appointments,
    employeeId,
    maxSlots = SMART_SLOT_LIMIT,
  } = params;

  if (
    isSalonClosedOnDate(salon, date) ||
    durationMin <= 0 ||
    !isDateInWindow(date)
  ) {
    return [];
  }

  const openMin = timeToMinutes(salon.opening_time);
  const closeMin = timeToMinutes(salon.closing_time);
  const stepMin = Math.max(
    5,
    Math.round((salon.avg_slot_time_min || 20) / 5) * 5,
  );

  let anchorMin = openMin;
  if (date === getTodayISO()) {
    const nowMin = currentMinutesOfDay();
    if (nowMin >= closeMin) return [];
    anchorMin =
      openMin + Math.ceil(Math.max(0, nowMin - openMin) / stepMin) * stepMin;
    if (anchorMin < nowMin) anchorMin += stepMin;
  }

  const availableSlots: TimeSlotOption[] = [];
  for (
    let start = anchorMin;
    start + durationMin <= closeMin && availableSlots.length < maxSlots;
    start += stepMin
  ) {
    const startTime = minutesToTime(start);
    const check = checkSlotConflict({
      salon,
      date,
      startTime,
      durationMin,
      employees,
      appointments,
      employeeId,
    });
    if (check.valid) {
      availableSlots.push({
        start_time: startTime,
        end_time: minutesToTime(start + durationMin),
        available: true,
        available_barbers: check.availableBarbers,
      });
    }
  }
  return availableSlots;
}

/**
 * Returns up to `count` preset times starting from the next rounded step (today)
 * or 10:00 AM (future days), used when no salon is selected yet.
 */
export function getUpcomingPresetTimes(
  date: string,
  count = SMART_SLOT_LIMIT,
  stepMin = 30,
): string[] {
  const startBase =
    date === getTodayISO()
      ? Math.max(9 * 60, Math.ceil(currentMinutesOfDay() / stepMin) * stepMin)
      : 10 * 60;
  const list: string[] = [];
  for (let t = startBase; t < 22 * 60 && list.length < count; t += stepMin) {
    list.push(minutesToTime(t));
  }
  return list;
}
