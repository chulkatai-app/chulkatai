import { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import {
  Calendar,
  Check,
  Clock,
  MapPin,
  Phone,
  Scissors,
  Star,
  User,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  cancelBooking,
  respondReschedule,
  submitReview,
} from '@/lib/api/bookings';
import { errorMessage } from '@/lib/api/client';
import { fetchPublicCatalog } from '@/lib/api/catalog';
import { Header } from '@/components/Header';
import {
  AlertBox,
  Button,
  ConfirmModal,
  StatusBadge,
} from '@/components/ui/Primitives';
import { formatTimeRange, serviceNamesFor } from '@/lib/format';
import { formatReadableDate, getTodayISO } from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore, useSession } from '@/store/appStore';

type ConfirmState = {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
};

const UPCOMING = ['Pending', 'Confirmed', 'Rescheduled', 'In Service'];
const HISTORY = ['Completed', 'Cancelled', 'Rejected'];

export default function BookingsScreen() {
  const { session, customer } = useSession();
  const theme = useAppStore((s) => s.theme);
  const appointments = useAppStore((s) => s.appointments);
  const salons = useAppStore((s) => s.salons);
  const employees = useAppStore((s) => s.employees);
  const services = useAppStore((s) => s.services);
  const contacts = useAppStore((s) => s.bookingSalonContacts);
  const refreshBookings = useAppStore((s) => s.refreshBookings);
  const setCatalog = useAppStore((s) => s.setCatalog);
  const p = usePalette(theme);

  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'upcoming' | 'history'>('upcoming');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const today = getTodayISO();

  useEffect(() => {
    if (params.tab === 'history' || params.tab === 'upcoming')
      setTab(params.tab);
  }, [params.tab]);

  useEffect(() => {
    if (customer) void refreshBookings().catch(() => undefined);
  }, [customer?.customer_id]);

  const onRefresh = async () => {
    if (!customer) return;
    setRefreshing(true);
    try {
      await refreshBookings();
    } finally {
      setRefreshing(false);
    }
  };

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setError(null);
    setBusyId(id);
    try {
      await fn();
      await refreshBookings();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const mine = useMemo(
    () =>
      customer
        ? appointments
            .filter((a) => a.customer_id === customer.customer_id)
            .sort((a, b) =>
              `${b.appointment_date}${b.start_time}`.localeCompare(
                `${a.appointment_date}${a.start_time}`,
              ),
            )
        : [],
    [appointments, customer],
  );

  const upcoming = mine.filter((a) => UPCOMING.includes(a.status));
  const history = mine.filter((a) => HISTORY.includes(a.status));
  const visible = tab === 'upcoming' ? upcoming : history;
  const totalSpent = useMemo(
    () =>
      mine
        .filter((a) => a.status === 'Completed')
        .reduce((sum, a) => sum + a.total_price, 0),
    [mine],
  );

  if (session.role === 'manager') return <Redirect href="/(tabs)/manager" />;

  if (!customer) {
    return (
      <SafeAreaView
        edges={['top']}
        className="bg-bg flex-1 items-center justify-center gap-3 p-6"
      >
        <View className="bg-card h-14 w-14 items-center justify-center rounded-[18px]">
          <Scissors size={24} color={p.brand} />
        </View>
        <Text className="text-ink text-lg font-extrabold">
          Sign in to view bookings
        </Text>
        <Text className="text-muted text-center text-[13px]">
          Track appointment confirmations and follow your live queue position.
        </Text>
        <Button
          size="lg"
          title="Sign in"
          onPress={() =>
            router.push({ pathname: '/auth', params: { role: 'customer' } })
          }
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} className="bg-card flex-1">
      <Header onLogoPress={() => router.replace('/(tabs)')} />
      <View className="border-border bg-card gap-3 border-y px-4 py-3">
        <View>
          <Text className="text-ink text-[22px] font-extrabold">
            My Bookings
          </Text>
          <Text className="text-muted text-xs">
            {customer.full_name} · Total spent ৳{totalSpent}
          </Text>
        </View>
        <View className="bg-subtle flex-row rounded-xl p-0.75">
          {(
            [
              ['upcoming', `Upcoming (${upcoming.length})`],
              ['history', `History (${history.length})`],
            ] as const
          ).map(([id, label]) => (
            <Pressable
              key={id}
              onPress={() => setTab(id)}
              className={`h-9 flex-1 items-center justify-center rounded-[9px] ${tab === id ? 'bg-card' : ''}`}
            >
              <Text
                className={`text-xs font-bold ${tab === id ? 'text-ink' : 'text-muted'}`}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        className="bg-bg flex-1"
        contentContainerClassName="gap-3 p-4 pb-8"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={p.brand}
          />
        }
      >
        {error ? (
          <AlertBox
            type="err"
            message={error}
            onDismiss={() => setError(null)}
          />
        ) : null}

        {visible.length === 0 ? (
          <View className="items-center gap-2 py-15">
            <Scissors size={24} color={p.brand} />
            <Text className="text-ink text-sm font-bold">
              No {tab === 'upcoming' ? 'upcoming' : 'past'} bookings
            </Text>
            <Text className="text-muted text-xs">
              Book any salon to track confirmation and live queue.
            </Text>
          </View>
        ) : (
          visible.map((appt) => {
            const salon = salons.find((x) => x.salon_id === appt.salon_id);
            const barber = employees.find(
              (e) => e.employee_id === appt.employee_id,
            );
            const salonPhone = contacts[appt.salon_id];
            const svcNames = serviceNamesFor(appt.service_ids, services).join(
              ', ',
            );
            const hasQueue =
              appt.queue_position != null && appt.queue_status != null;
            const hasOffer = Boolean(
              appt.proposed_date &&
              appt.proposed_start_time &&
              appt.proposed_end_time,
            );
            const ahead = appt.queue_ahead ?? 0;
            const isBusy = busyId === appt.appointment_id;
            const isLive = ['Confirmed', 'In Service'].includes(appt.status);
            const score = ratings[appt.appointment_id] ?? 0;

            return (
              <View
                key={appt.appointment_id}
                className="border-border bg-card gap-3 rounded-[18px] border p-4"
              >
                <View className="flex-row justify-between gap-2.5">
                  <View className="flex-1 gap-0.5">
                    <Text
                      numberOfLines={1}
                      className="text-ink text-base font-bold"
                    >
                      {salon?.salon_name ?? 'Salon'}
                    </Text>
                    <View className="flex-row items-center gap-1">
                      <MapPin size={12} color={p.muted} />
                      <Text numberOfLines={1} className="text-muted text-xs">
                        {salon?.salon_address ?? salon?.area ?? '—'}
                      </Text>
                    </View>
                  </View>
                  <View className="items-end gap-1">
                    <Text className="text-ink text-base font-extrabold">
                      ৳{appt.total_price}
                    </Text>
                    <StatusBadge status={appt.status} />
                  </View>
                </View>

                <View className="flex-row flex-wrap gap-3">
                  <MetaItem
                    icon={<Calendar size={13} color={p.muted} />}
                    text={formatReadableDate(appt.appointment_date)}
                  />
                  <MetaItem
                    icon={<Clock size={13} color={p.muted} />}
                    text={formatTimeRange(appt.start_time, appt.end_time)}
                  />
                  {barber ? (
                    <MetaItem
                      icon={<User size={13} color={p.muted} />}
                      text={barber.full_name}
                    />
                  ) : null}
                </View>

                {svcNames ? (
                  <View className="bg-subtle self-start rounded-lg px-2.5 py-1.25">
                    <Text className="text-ink-soft text-xs font-semibold">
                      {svcNames}
                    </Text>
                  </View>
                ) : null}

                {hasQueue && appt.appointment_date === today && isLive ? (
                  <View className="bg-success-bg flex-row items-center justify-between rounded-xl px-3 py-2.5">
                    <View className="flex-row items-center gap-2">
                      <View className="h-2 w-2 rounded-full bg-emerald-500" />
                      <Text className="text-success-text text-xs font-bold">
                        Queue #{appt.queue_position} ·{' '}
                        {appt.queue_status === 'In Service'
                          ? 'In chair now'
                          : ahead === 0
                            ? 'You’re next'
                            : `${ahead} ahead`}
                      </Text>
                    </View>
                    <Text className="text-success-text text-xs font-bold">
                      {appt.queue_status === 'In Service'
                        ? 'Active'
                        : ahead === 0
                          ? appt.queue_status
                          : `~${appt.estimated_wait_min ?? 0}m`}
                    </Text>
                  </View>
                ) : null}

                {hasOffer && appt.status === 'Rescheduled' ? (
                  <View className="bg-warn-bg gap-2.5 rounded-xl p-3">
                    <Text className="text-warn-text text-xs font-bold">
                      Rescheduled time:{' '}
                      {formatReadableDate(appt.proposed_date!)},{' '}
                      {formatTimeRange(
                        appt.proposed_start_time!,
                        appt.proposed_end_time!,
                      )}
                    </Text>
                    <View className="flex-row gap-2">
                      <Button
                        title="Accept"
                        variant="success"
                        size="sm"
                        className="flex-1"
                        loading={isBusy}
                        icon={<Check size={14} color="#ffffff" />}
                        onPress={() =>
                          void runAction(appt.appointment_id, () =>
                            respondReschedule(appt.appointment_id, true),
                          )
                        }
                      />
                      <Button
                        title="Decline"
                        variant="danger"
                        size="sm"
                        className="flex-1"
                        disabled={isBusy}
                        icon={
                          <X
                            size={14}
                            color={p.isDark ? '#fb7185' : '#be123c'}
                          />
                        }
                        onPress={() =>
                          setConfirmState({
                            title: 'Decline new time?',
                            message:
                              'This will decline the rescheduled slot offered by the salon.',
                            confirmLabel: 'Decline',
                            onConfirm: () =>
                              runAction(appt.appointment_id, () =>
                                respondReschedule(appt.appointment_id, false),
                              ),
                          })
                        }
                      />
                    </View>
                  </View>
                ) : null}

                {appt.status === 'Completed' ? (
                  appt.customer_rating ? (
                    <View className="flex-row items-center gap-1.5">
                      <Star size={14} color="#f59e0b" fill="#f59e0b" />
                      <Text className="text-warn-text text-xs font-bold">
                        Rated{barber ? ` ${barber.full_name}` : ''}{' '}
                        {appt.customer_rating}/5
                      </Text>
                    </View>
                  ) : (
                    <View className="border-border flex-row items-center justify-between gap-3 border-t pt-3">
                      <View className="flex-1 gap-1.5">
                        <Text className="text-muted text-xs font-medium">
                          {barber
                            ? `Rate ${barber.full_name}`
                            : `Rate ${salon?.salon_name ?? 'your visit'}`}
                        </Text>
                        <View className="flex-row gap-1.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Pressable
                              key={n}
                              hitSlop={6}
                              onPress={() =>
                                setRatings((prev) => ({
                                  ...prev,
                                  [appt.appointment_id]: n,
                                }))
                              }
                            >
                              <Star
                                size={22}
                                color={score >= n ? '#f59e0b' : p.muted}
                                fill={score >= n ? '#f59e0b' : 'transparent'}
                              />
                            </Pressable>
                          ))}
                        </View>
                      </View>
                      <Button
                        title="Post"
                        size="md"
                        className="min-w-22 px-5"
                        loading={isBusy}
                        onPress={() => {
                          if (!score)
                            return setError('Select 1 to 5 stars first.');
                          void runAction(appt.appointment_id, async () => {
                            await submitReview(appt.appointment_id, score);
                            setCatalog(await fetchPublicCatalog());
                          });
                        }}
                      />
                    </View>
                  )
                ) : null}

                {appt.status === 'Pending' ||
                (appt.status === 'Rescheduled' && !hasOffer) ? (
                  <View className="items-end">
                    <Button
                      title={isBusy ? 'Cancelling…' : 'Cancel Booking'}
                      variant="danger"
                      size="sm"
                      disabled={isBusy}
                      onPress={() =>
                        setConfirmState({
                          title: 'Cancel booking?',
                          message: `Cancel your request at ${salon?.salon_name ?? 'this salon'}? This cannot be undone.`,
                          confirmLabel: 'Cancel booking',
                          onConfirm: () =>
                            runAction(appt.appointment_id, () =>
                              cancelBooking(appt.appointment_id),
                            ),
                        })
                      }
                    />
                  </View>
                ) : null}

                {isLive ? (
                  <View className="border-border flex-row flex-wrap items-center justify-between gap-2 border-t pt-2.75">
                    <Text className="text-muted text-[11.5px]">
                      Need to cancel? Call the salon directly.
                    </Text>
                    {salonPhone ? (
                      <Pressable
                        onPress={() =>
                          void Linking.openURL(`tel:${salonPhone}`)
                        }
                        className="border-line active:bg-subtle flex-row items-center gap-1.5 rounded-[10px] border px-2.75 py-1.5"
                      >
                        <Phone size={13} color={p.brand} />
                        <Text className="text-ink text-xs font-bold">
                          {salonPhone}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      <ConfirmModal
        visible={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        message={confirmState?.message ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        cancelLabel="Keep"
        loading={Boolean(busyId)}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          const action = confirmState?.onConfirm;
          setConfirmState(null);
          if (action) void action();
        }}
      />
    </SafeAreaView>
  );
}

const MetaItem = ({ icon, text }: { icon: React.ReactNode; text: string }) => (
  <View className="flex-row items-center gap-1.25">
    {icon}
    <Text className="text-ink text-xs font-medium">{text}</Text>
  </View>
);
