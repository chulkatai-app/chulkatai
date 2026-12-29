import { useState } from 'react';
import * as Location from 'expo-location';
import { useAppStore } from '@/store/appStore';
import type { Appointment, Service } from '@/types/database';
import { formatTime12h } from './scheduling';

export const getInitials = (name?: string | null, fallback = '') => {
  if (!name) return fallback;
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')
  ).toUpperCase();
};

export const formatTimeRange = (start: string, end: string) =>
  `${formatTime12h(start)} – ${formatTime12h(end)}`;

export const formatNotificationMessage = (message: string) =>
  message
    .replace(/\bBooking\s+APT-[A-Za-z0-9-]+\s+on\b/gi, 'A booking on')
    .replace(/\bfor\s+APT-[A-Za-z0-9-]+\.?/gi, 'for the booking.')
    .replace(/\bAPT-[A-Za-z0-9-]+\b/gi, 'your booking')
    .replace(/\s{2,}/g, ' ')
    .trim();

export function resolveNotificationTarget(
  role: 'customer' | 'manager',
  n: { title?: string; message?: string; appointment_id?: string | null },
  appointments: Appointment[],
):
  | { kind: 'bookings'; tab: 'upcoming' | 'history' }
  | { kind: 'manager'; tab: 'requests' | 'queue' } {
  const appt = n.appointment_id
    ? appointments.find((a) => a.appointment_id === n.appointment_id)
    : null;
  if (role === 'customer') {
    const isHistory =
      Boolean(
        appt && ['Completed', 'Cancelled', 'Rejected'].includes(appt.status),
      ) || /cancel|reject|complet/i.test(n.title ?? '');
    return { kind: 'bookings', tab: isHistory ? 'history' : 'upcoming' };
  }
  const isQueue =
    Boolean(appt && ['Confirmed', 'In Service'].includes(appt.status)) ||
    /queue|arrived|in service|chair|reschedule accepted/i.test(
      `${n.title ?? ''} ${n.message ?? ''}`,
    );
  return { kind: 'manager', tab: isQueue ? 'queue' : 'requests' };
}

export const serviceNamesFor = (
  serviceIds: string[] | undefined,
  services: Service[],
) =>
  (serviceIds ?? [])
    .map((id) => services.find((s) => s.service_id === id)?.service_name)
    .filter(Boolean) as string[];

export function useAreaLocator() {
  const setDetectedArea = useAppStore((s) => s.setDetectedArea);
  const [locating, setLocating] = useState(false);

  const locate = async () => {
    if (locating) return;
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const [place] = await Location.reverseGeocodeAsync(pos.coords);
      const area =
        place?.district || place?.subregion || place?.city || place?.region;
      if (area) setDetectedArea(area);
    } catch {
      // ignore location errors gracefully
    } finally {
      setLocating(false);
    }
  };

  return { locating, locate };
}
