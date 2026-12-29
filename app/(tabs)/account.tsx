import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  CalendarCheck,
  ChevronRight,
  Heart,
  LocateFixed,
  LogOut,
  Moon,
  Settings,
  Store,
  Sun,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  ConfirmModal,
  Logo,
  SafeImage,
  StatusBadge,
} from '@/components/ui/Primitives';
import { getInitials, useAreaLocator } from '@/lib/format';
import { usePalette } from '@/lib/theme';
import { useAppStore, useSession } from '@/store/appStore';

const THEME_OPTIONS = [
  { mode: 'light', Icon: Sun },
  { mode: 'dark', Icon: Moon },
] as const;

export default function AccountScreen() {
  const { session, customer, salon } = useSession();
  const theme = useAppStore((s) => s.theme);
  const appointments = useAppStore((s) => s.appointments);
  const employees = useAppStore((s) => s.employees);
  const services = useAppStore((s) => s.services);
  const favoriteSalonIds = useAppStore((s) => s.favoriteSalonIds);
  const detectedArea = useAppStore((s) => s.detectedArea);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const logout = useAppStore((s) => s.logout);
  const p = usePalette(theme);
  const insets = useSafeAreaInsets();
  const { locating, locate } = useAreaLocator();
  const [logoutOpen, setLogoutOpen] = useState(false);

  const isGuest = session.role === 'guest';
  const isManager = session.role === 'manager';
  const isCustomer = session.role === 'customer';
  const isDark = theme === 'dark';

  const thumbX = useSharedValue(isDark ? 34 : 0);
  useEffect(() => {
    thumbX.value = withTiming(isDark ? 34 : 0, {
      duration: 170,
      easing: Easing.out(Easing.cubic),
    });
  }, [isDark, thumbX]);
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.value }],
  }));

  const customerStats = useMemo(() => {
    if (!customer) return { upcoming: 0, completed: 0, saved: 0 };
    const mine = appointments.filter(
      (a) => a.customer_id === customer.customer_id,
    );
    return {
      upcoming: mine.filter((a) =>
        ['Pending', 'Confirmed', 'Rescheduled', 'In Service'].includes(
          a.status,
        ),
      ).length,
      completed: mine.filter((a) => a.status === 'Completed').length,
      saved: favoriteSalonIds.length,
    };
  }, [appointments, favoriteSalonIds.length, customer]);

  const managerStats = useMemo(() => {
    const sid = salon?.salon_id;
    if (!sid) return { pending: 0, barbers: 0, services: 0 };
    return {
      pending: appointments.filter(
        (a) =>
          a.salon_id === sid && ['Pending', 'Rescheduled'].includes(a.status),
      ).length,
      barbers: employees.filter(
        (e) => e.salon_id === sid && e.status === 'Active',
      ).length,
      services: services.filter(
        (sv) => sv.salon_id === sid && sv.status === 'Active',
      ).length,
    };
  }, [appointments, employees, services, salon?.salon_id]);

  const statItems: Array<[string, number, string]> = isCustomer
    ? [
        ['Upcoming', customerStats.upcoming, '/(tabs)/bookings'],
        ['Completed', customerStats.completed, '/(tabs)/bookings'],
        ['Saved', customerStats.saved, '/(tabs)'],
      ]
    : [
        ['Pending', managerStats.pending, '/(tabs)/manager'],
        ['Barbers', managerStats.barbers, '/(tabs)/manager'],
        ['Services', managerStats.services, '/(tabs)/manager'],
      ];

  const openAuth = (role: 'customer' | 'manager') =>
    router.push({ pathname: '/auth', params: { role } });

  return (
    <View className="bg-bg flex-1">
      <View
        className="border-line bg-card border-b-[0.5px] px-4 pb-3"
        style={{ paddingTop: Math.max(insets.top, 12) + 6 }}
      >
        <Text className="text-ink text-[22px] font-extrabold tracking-[-0.4px]">
          Account
        </Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-4.5 p-4"
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 20) + 16,
        }}
      >
        {isGuest ? (
          <View className="border-line bg-card gap-3.5 rounded-2xl border-[0.5px] p-5">
            <Logo width={132} height={30} />
            <View className="gap-1">
              <Text className="text-ink text-[19px] font-extrabold">
                Sign in to CHULKATAI
              </Text>
              <Text className="text-muted text-[13px] leading-[19px]">
                Book your preferred barber, save favorite salons, and track your
                live queue.
              </Text>
            </View>
            <Button
              title="Sign in or create account"
              size="lg"
              onPress={() => openAuth('customer')}
            />
            <Pressable
              onPress={() => openAuth('manager')}
              className="border-line flex-row items-center justify-between border-t-[0.5px] pt-3 active:opacity-65"
            >
              <View className="flex-row items-center gap-2.5">
                <Store size={18} color={p.brand} />
                <View>
                  <Text className="text-ink text-[13.5px] font-bold">
                    Salon Manager Portal
                  </Text>
                  <Text className="text-muted text-[11.5px]">
                    List your salon & manage bookings
                  </Text>
                </View>
              </View>
              <ChevronRight size={17} color={p.muted} />
            </Pressable>
          </View>
        ) : (
          <GroupCard>
            <View className="flex-row items-center gap-3.25 p-4">
              {isManager && salon?.salon_logo_url ? (
                <SafeImage
                  uri={salon.salon_logo_url}
                  width={52}
                  height={52}
                  borderRadius={12}
                  useSalonFallback
                />
              ) : (
                <View className="bg-ink h-12 w-12 items-center justify-center rounded-full">
                  <Text className="text-on-ink text-[17px] font-extrabold">
                    {getInitials(
                      customer?.full_name ??
                        salon?.salon_name ??
                        salon?.manager_name,
                    )}
                  </Text>
                </View>
              )}
              <View className="flex-1 gap-0.5">
                <View className="flex-row items-center gap-2">
                  <Text
                    numberOfLines={1}
                    className="text-ink flex-1 text-[16.5px] font-bold"
                  >
                    {isCustomer
                      ? customer?.full_name
                      : salon?.salon_name || salon?.manager_name}
                  </Text>
                  {isManager && salon?.account_status ? (
                    <StatusBadge status={salon.account_status} />
                  ) : null}
                </View>
                <Text numberOfLines={1} className="text-muted text-[12.5px]">
                  {isCustomer
                    ? customer?.phone_number || customer?.email
                    : salon?.manager_name
                      ? `${salon.manager_name} · ${salon.area}`
                      : salon?.manager_contact}
                </Text>
              </View>
            </View>
            <View className="border-line flex-row border-t-[0.5px] py-2.75">
              {statItems.map(([label, val, href], idx) => (
                <Pressable
                  key={label}
                  onPress={() => router.push(href as never)}
                  className={`flex-1 items-center gap-px ${idx > 0 ? 'border-line border-l-[0.5px]' : ''}`}
                >
                  <Text className="text-ink text-base font-bold tabular-nums">
                    {val}
                  </Text>
                  <Text className="text-muted text-[11px]">{label}</Text>
                </Pressable>
              ))}
            </View>
          </GroupCard>
        )}

        {!isGuest ? (
          <View className="gap-1.5">
            <Text className="text-muted px-1 text-[11.5px] font-semibold tracking-[0.4px] uppercase">
              {isManager ? 'Salon' : 'Activity'}
            </Text>
            <GroupCard>
              {isCustomer ? (
                <>
                  <MenuRow
                    icon={<CalendarCheck size={18} color={p.inkSoft} />}
                    label="My Bookings"
                    rightText={
                      customerStats.upcoming > 0
                        ? `${customerStats.upcoming} active`
                        : undefined
                    }
                    onPress={() => router.push('/(tabs)/bookings')}
                  />
                  <MenuRow
                    divided
                    icon={<Heart size={18} color={p.inkSoft} />}
                    label="Saved Salons"
                    rightText={String(customerStats.saved)}
                    onPress={() => router.push('/(tabs)')}
                  />
                </>
              ) : (
                <>
                  <MenuRow
                    icon={<Store size={18} color={p.inkSoft} />}
                    label="Live Dashboard"
                    rightText={
                      managerStats.pending > 0
                        ? `${managerStats.pending} pending`
                        : undefined
                    }
                    onPress={() => router.push('/(tabs)/manager')}
                  />
                  <MenuRow
                    divided
                    icon={<Settings size={18} color={p.inkSoft} />}
                    label="Salon Profile & Hours"
                    onPress={() => router.push('/(tabs)/setup')}
                  />
                </>
              )}
            </GroupCard>
          </View>
        ) : null}

        <View className="gap-1.5">
          <Text className="text-muted px-1 text-[11.5px] font-semibold tracking-[0.4px] uppercase">
            Preferences
          </Text>
          <GroupCard>
            <MenuRow
              icon={
                locating ? (
                  <ActivityIndicator size="small" color={p.brand} />
                ) : (
                  <LocateFixed size={18} color={p.inkSoft} />
                )
              }
              label="Location"
              rightText={
                locating ? 'Detecting…' : (detectedArea ?? 'Detect area')
              }
              onPress={() => {
                if (!locating) void locate();
              }}
            />
            <View className="border-line flex-row items-center justify-between border-t-[0.5px] px-3.75 py-2.75">
              <View className="flex-row items-center gap-2.75">
                {isDark ? (
                  <Moon size={18} color={p.inkSoft} />
                ) : (
                  <Sun size={18} color={p.inkSoft} />
                )}
                <Text className="text-ink text-sm font-semibold">Theme</Text>
              </View>
              <View className="bg-subtle relative h-8 w-18.5 flex-row items-center rounded-2xl p-0.75">
                <Animated.View
                  className="bg-card absolute top-0.75 left-0.75 h-6.5 w-8.5 rounded-[13px]"
                  style={thumbStyle}
                />
                {THEME_OPTIONS.map(({ mode, Icon }) => {
                  const active = theme === mode;
                  return (
                    <Pressable
                      key={mode}
                      hitSlop={6}
                      accessibilityLabel={`${mode} mode`}
                      onPress={() => {
                        if (!active) toggleTheme();
                      }}
                      className="h-6.5 w-8.5 items-center justify-center rounded-[13px]"
                    >
                      <Icon
                        size={14}
                        color={active ? p.ink : p.muted}
                        strokeWidth={active ? 2.2 : 1.8}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </GroupCard>
        </View>

        {!isGuest ? (
          <GroupCard>
            <Pressable
              onPress={() => setLogoutOpen(true)}
              className="active:bg-danger-bg flex-row items-center justify-center gap-2 py-3.5"
            >
              <LogOut size={17} color={p.brand} />
              <Text className="text-brand text-sm font-bold">Log out</Text>
            </Pressable>
          </GroupCard>
        ) : null}
      </ScrollView>

      <ConfirmModal
        visible={logoutOpen}
        title="Log out?"
        message="You can sign back in anytime to access your account."
        confirmLabel="Log out"
        cancelLabel="Stay"
        onCancel={() => setLogoutOpen(false)}
        onConfirm={() => {
          setLogoutOpen(false);
          logout();
          router.replace('/(tabs)');
        }}
      />
    </View>
  );
}

const GroupCard = ({ children }: { children: React.ReactNode }) => (
  <View className="border-line bg-card overflow-hidden rounded-[14px] border-[0.5px]">
    {children}
  </View>
);

const MenuRow = ({
  icon,
  label,
  rightText,
  divided = false,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  rightText?: string;
  divided?: boolean;
  onPress: () => void;
}) => {
  const p = usePalette(useAppStore((s) => s.theme));
  return (
    <Pressable
      onPress={onPress}
      className={`active:bg-subtle flex-row items-center justify-between px-3.75 py-3.5 ${
        divided ? 'border-line border-t-[0.5px]' : ''
      }`}
    >
      <View className="flex-row items-center gap-2.75">
        {icon}
        <Text className="text-ink text-sm font-semibold">{label}</Text>
      </View>
      <View className="flex-row items-center gap-1">
        {rightText ? (
          <Text className="text-muted text-[12.5px] font-medium">
            {rightText}
          </Text>
        ) : null}
        <ChevronRight size={16} color={p.muted} />
      </View>
    </Pressable>
  );
};
