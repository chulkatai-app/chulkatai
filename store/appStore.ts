import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { signOut } from '@/lib/api/auth';
import { fetchCustomerBookings } from '@/lib/api/bookings';
import { BASE_CATEGORIES, fetchPublicCatalog } from '@/lib/api/catalog';
import { fetchManagerData } from '@/lib/api/manager';
import {
  deleteAllNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotifRole,
} from '@/lib/api/notifications';
import { unregisterDevicePushToken } from '@/lib/api/push';
import type {
  ActiveSession,
  Appointment,
  AppNotification,
  Customer,
  Employee,
  ManagerCustomerSummary,
  Salon,
  Service,
  ServiceCategoryItem,
} from '@/types/database';

type ManagerTab = 'requests' | 'queue' | 'barbers' | 'services';
type Theme = 'light' | 'dark';

type CatalogData = Awaited<ReturnType<typeof fetchPublicCatalog>>;
type BookingsData = Awaited<ReturnType<typeof fetchCustomerBookings>>;
type ManagerData = Awaited<ReturnType<typeof fetchManagerData>>;

const THEME_KEY = 'chulkatai:theme';
const favKey = (cid: string) => `chulkatai:favs:${cid}`;
const clearedKey = (role: NotifRole, id: string) =>
  `chulkatai:notifs_cleared:${role}:${id}`;

export const sessionRecipient = (
  session: ActiveSession,
): { role: NotifRole; id: string } | null =>
  session.role === 'customer'
    ? { role: 'customer', id: session.customer_id }
    : session.role === 'manager'
      ? { role: 'manager', id: session.salon_id }
      : null;

const emptyData = {
  managerCustomers: [] as ManagerCustomerSummary[],
  salons: [] as Salon[],
  employees: [] as Employee[],
  services: [] as Service[],
  serviceCategories: BASE_CATEGORIES as ServiceCategoryItem[],
  salonQueueCounts: {} as Record<string, number>,
  bookingSalonContacts: {} as Record<string, string>,
  appointments: [] as Appointment[],
  notifications: [] as AppNotification[],
  favoriteSalonIds: [] as string[],
  detectedArea: null as string | null,
  session: { role: 'guest' } as ActiveSession,
};

type AppState = typeof emptyData & {
  theme: Theme;
  sessionVersion: number;
  managerTabTarget: { tab: ManagerTab; seq: number } | null;

  loadTheme: () => Promise<void>;
  toggleTheme: () => void;
  setDetectedArea: (area: string | null) => void;
  setManagerTabTarget: (tab: ManagerTab) => void;

  setCustomer: (profile: Customer) => void;
  setManager: (profile: Salon) => void;
  setCatalog: (catalog: CatalogData) => void;
  setCustomerBookings: (data: BookingsData) => void;
  setManagerData: (data: ManagerData) => void;

  refreshCatalog: () => Promise<void>;
  refreshBookings: () => Promise<void>;
  refreshManager: (salonId?: string) => Promise<void>;
  logout: () => void;

  toggleFavorite: (salonId: string) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  clearNotifications: () => void;
};

export const useAppStore = create<AppState>()((set, get) => {
  const applyTheme = (theme: Theme) => {
    Appearance.setColorScheme(theme);
    set({ theme });
  };

  const applyClearedCutoff = (session: ActiveSession) => {
    const target = sessionRecipient(session);
    if (!target) return;
    void AsyncStorage.getItem(clearedKey(target.role, target.id))
      .then((cutoff) => {
        if (!cutoff) return;
        set((s) => ({
          notifications: s.notifications.filter((n) => n.created_at > cutoff),
        }));
      })
      .catch(() => undefined);
  };

  return {
    ...emptyData,
    theme: 'dark',
    sessionVersion: 0,
    managerTabTarget: null,

    loadTheme: async () => {
      try {
        const saved = await AsyncStorage.getItem(THEME_KEY);
        applyTheme(saved === 'light' || saved === 'dark' ? saved : 'dark');
      } catch {
        Appearance.setColorScheme('dark');
      }
    },

    toggleTheme: () => {
      const next: Theme = get().theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      void AsyncStorage.setItem(THEME_KEY, next).catch(() => undefined);
    },

    setDetectedArea: (detectedArea) => set({ detectedArea }),

    setManagerTabTarget: (tab) =>
      set((s) => ({
        managerTabTarget: { tab, seq: (s.managerTabTarget?.seq ?? 0) + 1 },
      })),

    setCustomer: (profile) => {
      const s = get();
      const changed =
        s.session.role !== 'customer' ||
        s.session.customer_id !== profile.customer_id;
      set({
        ...emptyData,
        salons: s.salons,
        employees: s.employees,
        services: s.services,
        serviceCategories: s.serviceCategories,
        salonQueueCounts: s.salonQueueCounts,
        detectedArea: s.detectedArea,
        sessionVersion: s.sessionVersion + (changed ? 1 : 0),
        session: {
          role: 'customer',
          customer_id: profile.customer_id,
          auth_source: 'supabase',
          profile,
        },
      });
      void AsyncStorage.getItem(favKey(profile.customer_id))
        .then((raw) => {
          if (raw) set({ favoriteSalonIds: JSON.parse(raw) as string[] });
        })
        .catch(() => undefined);
    },

    setManager: (profile) => {
      const s = get();
      const changed =
        s.session.role !== 'manager' ||
        (Boolean(s.session.salon_id) &&
          s.session.salon_id !== profile.salon_id);
      set({
        ...emptyData,
        salons: s.salons,
        serviceCategories: s.serviceCategories,
        salonQueueCounts: s.salonQueueCounts,
        detectedArea: s.detectedArea,
        sessionVersion: s.sessionVersion + (changed ? 1 : 0),
        session: {
          role: 'manager',
          salon_id: profile.salon_id,
          manager_contact: profile.manager_contact,
          auth_source: 'supabase',
          profile,
        },
      });
    },

    setCatalog: (catalog) =>
      set((s) => ({
        salons: catalog.salons,
        employees:
          s.session.role === 'manager' ? s.employees : catalog.employees,
        services: s.session.role === 'manager' ? s.services : catalog.services,
        serviceCategories: catalog.serviceCategories,
        salonQueueCounts: catalog.salonQueueCounts,
      })),

    setCustomerBookings: (data) => {
      set(data);
      applyClearedCutoff(get().session);
    },

    setManagerData: (data) => {
      set(data);
      applyClearedCutoff(get().session);
    },

    refreshCatalog: async () => get().setCatalog(await fetchPublicCatalog()),

    refreshBookings: async () => {
      const { session } = get();
      if (session.role !== 'customer') return;
      get().setCustomerBookings(
        await fetchCustomerBookings(session.customer_id),
      );
    },

    refreshManager: async (salonId) => {
      const { session } = get();
      const id =
        salonId ?? (session.role === 'manager' ? session.salon_id : '');
      if (!id) return;
      const [data, catalog] = await Promise.all([
        fetchManagerData(id),
        fetchPublicCatalog(),
      ]);
      get().setCatalog(catalog);
      get().setManagerData(data);
    },

    logout: () => {
      const s = get();
      void unregisterDevicePushToken().finally(() => void signOut());
      set({
        ...emptyData,
        salons: s.salons,
        serviceCategories: s.serviceCategories,
        salonQueueCounts: s.salonQueueCounts,
        sessionVersion: s.sessionVersion + 1,
      });
      void get()
        .refreshCatalog()
        .catch(() => undefined);
    },

    toggleFavorite: (salonId) => {
      const { session, favoriteSalonIds } = get();
      if (session.role !== 'customer') return;
      const next = favoriteSalonIds.includes(salonId)
        ? favoriteSalonIds.filter((id) => id !== salonId)
        : [...favoriteSalonIds, salonId];
      set({ favoriteSalonIds: next });
      void AsyncStorage.setItem(
        favKey(session.customer_id),
        JSON.stringify(next),
      ).catch(() => undefined);
    },

    markRead: (id) => {
      set((s) => ({
        notifications: s.notifications.map((n) =>
          n.id === id ? { ...n, read: true } : n,
        ),
      }));
      void markNotificationRead(id).catch(() => undefined);
    },

    markAllRead: () => {
      const target = sessionRecipient(get().session);
      set((s) => ({
        notifications: s.notifications.map((n) => ({ ...n, read: true })),
      }));
      if (target) {
        void markAllNotificationsRead(target.role, target.id).catch(
          () => undefined,
        );
      }
    },

    clearNotifications: () => {
      const target = sessionRecipient(get().session);
      if (!target) return;
      set({ notifications: [] });
      void AsyncStorage.setItem(
        clearedKey(target.role, target.id),
        new Date().toISOString(),
      ).catch(() => undefined);
      void markAllNotificationsRead(target.role, target.id).catch(
        () => undefined,
      );
      void deleteAllNotifications(target.role, target.id).catch(
        () => undefined,
      );
    },
  };
});

export function useSession() {
  const session = useAppStore((s) => s.session);
  const notifications = useAppStore((s) => s.notifications);
  const target = sessionRecipient(session);
  return {
    session,
    customer: session.role === 'customer' ? (session.profile ?? null) : null,
    salon: session.role === 'manager' ? (session.profile ?? null) : null,
    unreadNotifications: target
      ? notifications.filter(
          (n) =>
            !n.read &&
            n.recipient_role === target.role &&
            n.recipient_id === target.id,
        )
      : [],
  };
}
