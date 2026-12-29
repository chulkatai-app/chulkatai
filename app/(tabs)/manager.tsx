import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Header } from '@/components/Header';
import { BarbersTab } from '@/components/manager/BarbersTab';
import { QueueTab } from '@/components/manager/QueueTab';
import {
  RequestsTab,
  type ConfirmState,
} from '@/components/manager/RequestsTab';
import { ServicesTab } from '@/components/manager/ServicesTab';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { DateStrip } from '@/components/ui/DateTimeControls';
import { AlertBox, Button, ConfirmModal } from '@/components/ui/Primitives';
import { TimePicker } from '@/components/ui/TimePicker';
import { errorMessage } from '@/lib/api/client';
import { proposeReschedule } from '@/lib/api/manager';
import { getAllowedBookingDates, getTodayISO } from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore, useSession } from '@/store/appStore';

const TABS = ['requests', 'queue', 'barbers', 'services'] as const;

export default function ManagerScreen() {
  const { salon } = useSession();
  const theme = useAppStore((s) => s.theme);
  const appointmentsAll = useAppStore((s) => s.appointments);
  const employees = useAppStore((s) => s.employees);
  const servicesAll = useAppStore((s) => s.services);
  const managerTabTarget = useAppStore((s) => s.managerTabTarget);
  const refreshManager = useAppStore((s) => s.refreshManager);

  const p = usePalette(theme);
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const pagerRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const lastTargetSeq = useRef(0);

  const [tabIdx, setTabIdx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const today = getTodayISO();
  const allowedDates = useMemo(() => getAllowedBookingDates(), []);
  const [reschedId, setReschedId] = useState<string | null>(null);
  const [reschedDate, setReschedDate] = useState(today);
  const [reschedTime, setReschedTime] = useState('17:00');
  const [savingResched, setSavingResched] = useState(false);

  const salonId = salon?.salon_id;

  useEffect(() => {
    if (!managerTabTarget || managerTabTarget.seq === lastTargetSeq.current)
      return;
    lastTargetSeq.current = managerTabTarget.seq;
    const idx = TABS.indexOf(managerTabTarget.tab);
    if (idx >= 0) {
      setTabIdx(idx);
      pagerRef.current?.scrollTo({ x: idx * screenW, animated: false });
    }
  }, [managerTabTarget, screenW]);

  const onNotice = (ok: boolean, text: string) =>
    setNotice({ type: ok ? 'ok' : 'err', text });
  const goTab = (idx: number) => {
    setTabIdx(idx);
    pagerRef.current?.scrollTo({ x: idx * screenW, animated: true });
  };

  const appointments = useMemo(
    () =>
      salonId
        ? appointmentsAll
            .filter((a) => a.salon_id === salonId)
            .sort((a, b) =>
              `${a.appointment_date}${a.start_time}`.localeCompare(
                `${b.appointment_date}${b.start_time}`,
              ),
            )
        : [],
    [appointmentsAll, salonId],
  );

  const pending = appointments.filter(
    (a) => a.status === 'Pending' || a.status === 'Rescheduled',
  );
  const active = appointments.filter((a) =>
    ['Confirmed', 'In Service'].includes(a.status),
  );
  const barbers = employees.filter((e) => e.salon_id === salonId);
  const activeBarbers = barbers.filter((b) => b.status === 'Active');
  const services = servicesAll.filter((sv) => sv.salon_id === salonId);
  const queue = appointments
    .filter(
      (a) =>
        a.appointment_date === today &&
        a.queue_position != null &&
        a.status !== 'Cancelled' &&
        a.status !== 'Rescheduled',
    )
    .sort((a, b) => (a.queue_position ?? 0) - (b.queue_position ?? 0));

  const revenue = appointments
    .filter(
      (a) =>
        a.appointment_date === today &&
        ['Confirmed', 'In Service', 'Completed'].includes(a.status),
    )
    .reduce((sum, a) => sum + a.total_price, 0);

  const onRefresh = async () => {
    if (!salonId) return;
    setRefreshing(true);
    try {
      await refreshManager(salonId);
    } finally {
      setRefreshing(false);
    }
  };

  const submitReschedule = async () => {
    if (!reschedId || !salonId) return;
    setSavingResched(true);
    try {
      await proposeReschedule(reschedId, reschedDate, reschedTime);
      await refreshManager(salonId);
      setReschedId(null);
      onNotice(true, 'New time sent to customer.');
    } catch (err) {
      onNotice(false, errorMessage(err));
    } finally {
      setSavingResched(false);
    }
  };

  if (!salon || !salonId) {
    return (
      <View
        className="bg-bg flex-1 items-center justify-center gap-3 p-6"
        style={{ paddingTop: insets.top }}
      >
        <Text className="text-ink text-lg font-extrabold">
          Finish setting up your salon
        </Text>
        <Button
          title="Open Salon Setup"
          onPress={() => router.replace('/(tabs)/setup')}
        />
      </View>
    );
  }

  const tabLabels = [
    `Requests (${pending.length})`,
    `Queue (${queue.length})`,
    `Barbers (${activeBarbers.length})`,
    `Services (${services.length})`,
  ];
  const kpis: Array<[string, string | number]> = [
    ['Pending', pending.length],
    ['In Queue', queue.filter((q) => q.queue_status !== 'Completed').length],
    ['Barbers', activeBarbers.length],
    ['Today', `৳${revenue}`],
  ];
  const refreshCtrl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => void onRefresh()}
      tintColor={p.brand}
    />
  );

  return (
    <View className="bg-card flex-1" style={{ paddingTop: insets.top }}>
      <Header
        onLogoPress={() => goTab(0)}
        onSelectManagerTab={(t) => goTab(TABS.indexOf(t))}
      />

      <View className="border-line bg-card border-y-[0.5px]">
        <View className="flex-row items-center justify-between px-4 pt-3 pb-2.5">
          <View className="flex-1 pr-2.5">
            <Text numberOfLines={1} className="text-ink text-lg font-extrabold">
              {salon.salon_name}
            </Text>
            <Text numberOfLines={1} className="text-muted mt-px text-xs">
              {salon.salon_address}
            </Text>
          </View>
          <Button
            title="Edit profile"
            variant="outline"
            size="sm"
            onPress={() => router.push('/(tabs)/setup')}
          />
        </View>

        <View className="border-line flex-row border-t-[0.5px] py-2.5">
          {kpis.map(([label, val], idx) => (
            <View
              key={label}
              className={`flex-1 items-center gap-px ${idx > 0 ? 'border-line border-l-[0.5px]' : ''}`}
            >
              <Text className="text-ink text-base font-extrabold tabular-nums">
                {val}
              </Text>
              <Text className="text-muted text-[10.5px] font-semibold">
                {label}
              </Text>
            </View>
          ))}
        </View>

        <View className="border-line flex-row border-t-[0.5px]">
          {TABS.map((t, i) => {
            const isActive = tabIdx === i;
            return (
              <Pressable
                key={t}
                onPress={() => goTab(i)}
                className={`flex-1 items-center border-b-2 py-2.75 ${
                  isActive ? 'border-ink' : 'border-transparent'
                }`}
              >
                <Text
                  numberOfLines={1}
                  className={`text-[11.5px] ${isActive ? 'text-ink font-bold' : 'text-muted font-medium'}`}
                >
                  {tabLabels[i]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {notice ? (
        <View className="bg-bg px-4 pt-3">
          <AlertBox
            type={notice.type}
            message={notice.text}
            onDismiss={() => setNotice(null)}
          />
        </View>
      ) : null}

      <ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const next = Math.round(e.nativeEvent.contentOffset.x / screenW);
          if (next >= 0 && next < TABS.length) setTabIdx(next);
        }}
        className="bg-bg flex-1"
      >
        <ScrollView
          style={{ width: screenW }}
          contentContainerClassName="gap-3.5 p-3.5 pb-8"
          refreshControl={refreshCtrl}
        >
          <RequestsTab
            salonId={salonId}
            pending={pending}
            active={active}
            barbers={barbers}
            onNotice={onNotice}
            onConfirm={setConfirmState}
            onReschedule={(appt) => {
              setReschedDate(appt.appointment_date);
              setReschedTime(appt.start_time.slice(0, 5));
              setReschedId(appt.appointment_id);
            }}
          />
        </ScrollView>

        <ScrollView
          style={{ width: screenW }}
          contentContainerClassName="gap-3.5 p-3.5 pb-8"
          refreshControl={refreshCtrl}
        >
          <QueueTab
            salonId={salonId}
            today={today}
            queue={queue}
            onNotice={onNotice}
          />
        </ScrollView>

        <ScrollView
          style={{ width: screenW }}
          contentContainerClassName="gap-3.5 p-3.5 pb-8"
        >
          <BarbersTab
            salonId={salonId}
            barbers={barbers}
            onNotice={onNotice}
            onConfirm={setConfirmState}
          />
        </ScrollView>

        <ScrollView
          style={{ width: screenW }}
          contentContainerClassName="gap-3.5 p-3.5 pb-8"
        >
          <ServicesTab
            salonId={salonId}
            services={services}
            onNotice={onNotice}
          />
        </ScrollView>
      </ScrollView>

      <BottomSheet
        visible={Boolean(reschedId)}
        title="Reschedule booking"
        onClose={() => setReschedId(null)}
      >
        <DateStrip
          dates={allowedDates}
          value={reschedDate}
          onChange={setReschedDate}
        />
        <TimePicker value={reschedTime} onChange={setReschedTime} />
        <Button
          title="Send reschedule"
          size="lg"
          loading={savingResched}
          onPress={() => void submitReschedule()}
        />
      </BottomSheet>

      <ConfirmModal
        visible={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        message={confirmState?.message ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        cancelLabel="Keep"
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          const action = confirmState?.onConfirm;
          setConfirmState(null);
          action?.();
        }}
      />
    </View>
  );
}
