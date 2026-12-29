import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Calendar,
  Check,
  CheckCircle2,
  MapPin,
  Phone,
  Scissors,
  Star,
  UserCheck,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBooking } from '@/lib/api/bookings';
import { fetchSalonBusySlots } from '@/lib/api/catalog';
import { errorMessage } from '@/lib/api/client';
import { getCategoryImageUrl } from '@/lib/api/storage';
import {
  DateStrip,
  SlotGrid,
  TimeModeToggle,
} from '@/components/ui/DateTimeControls';
import { AlertBox, Button, Chip, SafeImage } from '@/components/ui/Primitives';
import { TimePicker } from '@/components/ui/TimePicker';
import { formatTimeRange } from '@/lib/format';
import {
  addDaysISO,
  calculateAvailableSlots,
  checkSlotConflict,
  formatReadableDate,
  formatTime12h,
  getAllowedBookingDates,
  getTodayISO,
  isSalonClosedOnDate,
} from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';
import type { Appointment } from '@/types/database';

type BusySlot = Pick<
  Appointment,
  'appointment_date' | 'start_time' | 'end_time' | 'employee_id'
>;

export default function SalonDetailScreen() {
  const {
    id,
    serviceIds: initSvcParam,
    date: initDateParam,
    startTime: initTimeParam,
  } = useLocalSearchParams<{
    id: string;
    serviceIds?: string;
    date?: string;
    startTime?: string;
  }>();

  const theme = useAppStore((s) => s.theme);
  const role = useAppStore((s) => s.session.role);
  const salons = useAppStore((s) => s.salons);
  const services = useAppStore((s) => s.services);
  const employees = useAppStore((s) => s.employees);
  const refreshBookings = useAppStore((s) => s.refreshBookings);
  const p = usePalette(theme);
  const insets = useSafeAreaInsets();

  const salon = salons.find((sl) => sl.salon_id === id);
  const salonServices = useMemo(
    () =>
      salon
        ? services.filter(
            (sv) => sv.salon_id === salon.salon_id && sv.status === 'Active',
          )
        : [],
    [services, salon],
  );
  const salonBarbers = useMemo(
    () =>
      salon
        ? employees.filter(
            (e) => e.salon_id === salon.salon_id && e.status === 'Active',
          )
        : [],
    [employees, salon],
  );

  const allowedDates = useMemo(() => getAllowedBookingDates(), []);
  const today = getTodayISO();
  const tomorrow = addDaysISO(today, 1);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initSvcParam ? initSvcParam.split(',').filter(Boolean) : [],
  );
  const [showAllServices, setShowAllServices] = useState(false);
  const [selectedBarberId, setSelectedBarberId] = useState<string | null>(null);
  const [date, setDate] = useState(() =>
    initDateParam && allowedDates.some((d) => d.iso === initDateParam)
      ? initDateParam
      : today,
  );
  const [timeMode, setTimeMode] = useState<'slots' | 'clock'>('slots');
  const [startTime, setStartTime] = useState<string | null>(
    initTimeParam || null,
  );
  const [busySlots, setBusySlots] = useState<BusySlot[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  useEffect(() => {
    if (!salon) return;
    let active = true;
    void fetchSalonBusySlots(salon.salon_id, date)
      .then((rows) => active && setBusySlots(rows))
      .catch(() => active && setBusySlots([]));
    return () => {
      active = false;
    };
  }, [salon?.salon_id, date]);

  const slotAppointments = useMemo<Appointment[]>(
    () =>
      salon
        ? busySlots.map((slot, idx) => ({
            appointment_id: `BUSY-${idx}`,
            customer_id: '',
            salon_id: salon.salon_id,
            employee_id: slot.employee_id,
            appointment_date: slot.appointment_date,
            start_time: slot.start_time,
            end_time: slot.end_time,
            total_price: 0,
            status: 'Confirmed',
            request_date: '',
          }))
        : [],
    [busySlots, salon],
  );

  const picked = useMemo(
    () => salonServices.filter((sv) => selectedIds.includes(sv.service_id)),
    [salonServices, selectedIds],
  );
  const totalPrice = useMemo(
    () => picked.reduce((sum, sv) => sum + sv.price, 0),
    [picked],
  );
  const totalDuration = useMemo(
    () => picked.reduce((sum, sv) => sum + sv.duration_min, 0),
    [picked],
  );

  const slotArgs = {
    salon,
    date,
    durationMin: totalDuration,
    employees,
    appointments: slotAppointments,
    employeeId: selectedBarberId,
  };
  const slots = useMemo(
    () =>
      salon && totalDuration > 0
        ? calculateAvailableSlots({ ...slotArgs, salon })
        : [],
    [salon, date, totalDuration, employees, slotAppointments, selectedBarberId],
  );
  const slotConflict = useMemo(
    () =>
      salon && startTime && totalDuration > 0
        ? checkSlotConflict({ ...slotArgs, salon, startTime })
        : null,
    [
      salon,
      date,
      startTime,
      totalDuration,
      employees,
      slotAppointments,
      selectedBarberId,
    ],
  );

  const closed = salon ? isSalonClosedOnDate(salon, date) : false;
  const hasOverlapError = Boolean(
    picked.length > 0 && startTime && slotConflict && !slotConflict.valid,
  );
  const defaultClockTime =
    startTime ?? slots[0]?.start_time ?? salon?.opening_time ?? '10:00';
  const activeFg = p.isDark ? '#18191d' : '#ffffff';

  const visibleServices = useMemo(() => {
    if (showAllServices || salonServices.length <= 4) return salonServices;
    const extraPicked = salonServices
      .slice(4)
      .filter((sv) => selectedIds.includes(sv.service_id));
    return [...salonServices.slice(0, 4), ...extraPicked];
  }, [salonServices, showAllServices, selectedIds]);

  const toggleService = (serviceId: string) => {
    setErrorMsg(null);
    setStartTime(null);
    setSelectedIds((prev) =>
      prev.includes(serviceId)
        ? prev.filter((x) => x !== serviceId)
        : [...prev, serviceId],
    );
  };

  const submitRequest = async () => {
    if (!salon) return;
    setErrorMsg(null);
    if (!selectedIds.length)
      return setErrorMsg('Select at least one service to continue.');
    if (!startTime) return setErrorMsg('Choose an available time slot.');
    if (slotConflict && !slotConflict.valid) {
      return setErrorMsg(
        slotConflict.reason ??
          'This time overlaps with an existing booking. Please choose another time.',
      );
    }
    if (role !== 'customer')
      return router.push({ pathname: '/auth', params: { role: 'customer' } });

    setSubmitting(true);
    try {
      const appt = await createBooking({
        salon_id: salon.salon_id,
        service_ids: selectedIds,
        appointment_date: date,
        start_time: startTime,
        employee_id: selectedBarberId,
      });
      await refreshBookings();
      setSubmittedId(appt.appointment_id);
    } catch (err) {
      setErrorMsg(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (!salon) {
    return (
      <View className="bg-bg flex-1 items-center justify-center gap-3 p-6">
        <Text className="text-ink text-base font-bold">Salon not found</Text>
        <Button title="Go back" onPress={() => router.back()} />
      </View>
    );
  }

  if (submittedId) {
    return (
      <View
        className="bg-card flex-1 items-center justify-center gap-3.5 px-7"
        style={{
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 20,
        }}
      >
        <View className="h-16 w-16 items-center justify-center rounded-full bg-emerald-600">
          <CheckCircle2 size={34} color="#ffffff" />
        </View>
        <Text className="text-ink text-[22px] font-extrabold tracking-[-0.3px]">
          Booking Requested
        </Text>
        <Text className="text-muted text-center text-[13.5px] leading-5">
          Your request at{' '}
          <Text className="text-ink font-bold">{salon.salon_name}</Text> for{' '}
          {formatReadableDate(date)} at{' '}
          {startTime ? formatTime12h(startTime) : ''} is awaiting confirmation.
        </Text>
        <Text className="text-muted text-[11.5px]">Ref: {submittedId}</Text>
        <View className="mt-2.5 w-full gap-2.5">
          <Button
            size="lg"
            title="View My Bookings"
            onPress={() => router.replace('/(tabs)/bookings')}
          />
          <Button
            size="lg"
            variant="outline"
            title="Back to Explore"
            onPress={() => router.back()}
          />
        </View>
      </View>
    );
  }

  return (
    <View className="bg-card flex-1">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}
      >
        <View className="relative">
          <SafeImage
            uri={salon.salon_logo_url}
            height={230}
            borderRadius={0}
            useSalonFallback
          />
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityLabel="Close"
            className="absolute right-4 h-9 w-9 items-center justify-center rounded-full bg-black/50 active:opacity-80"
            style={{ top: Math.max(insets.top, 14) + 6 }}
          >
            <X size={19} color="#ffffff" />
          </Pressable>
        </View>

        <View className="gap-1.5 p-4">
          <View className="flex-row items-center justify-between gap-2.5">
            <Text
              numberOfLines={1}
              className="text-ink flex-1 text-[21px] font-extrabold tracking-[-0.3px]"
            >
              {salon.salon_name}
            </Text>
            <View className="flex-row items-center gap-1">
              <Star size={14} color="#f59e0b" fill="#f59e0b" />
              <Text className="text-ink text-[13.5px] font-extrabold">
                {salon.rating.toFixed(1)}
              </Text>
              <Text className="text-muted text-xs">({salon.review_count})</Text>
            </View>
          </View>
          <View className="flex-row items-center gap-1.25">
            <MapPin size={13} color={p.muted} />
            <Text numberOfLines={1} className="text-muted flex-1 text-[12.5px]">
              {salon.salon_address}
            </Text>
          </View>
          <View className="mt-0.5 flex-row flex-wrap items-center justify-between gap-2">
            <Text className="text-ink-soft text-[12.5px]">
              {salonBarbers.length} barbers ·{' '}
              {formatTimeRange(salon.opening_time, salon.closing_time)}
            </Text>
            {salon.manager_contact ? (
              <Pressable
                onPress={() =>
                  void Linking.openURL(`tel:${salon.manager_contact}`)
                }
                hitSlop={6}
                className="flex-row items-center gap-1.25"
              >
                <Phone size={13} color={p.brand} />
                <Text className="text-ink text-[12.5px] font-bold">
                  {salon.manager_contact}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {salon.salon_description ? (
            <Text className="text-muted mt-1 text-[13px] leading-[19px]">
              {salon.salon_description}
            </Text>
          ) : null}
        </View>

        <View className="bg-bg h-2" />

        <View className="px-4 pt-4.5 pb-2.5">
          <SectionHeader
            icon={<Scissors size={15} color={p.brand} />}
            title="1. Choose services"
            className="mb-2"
          />
          {visibleServices.map((svc, idx) => {
            const active = selectedIds.includes(svc.service_id);
            return (
              <Pressable
                key={svc.service_id}
                onPress={() => toggleService(svc.service_id)}
                className={`flex-row items-center gap-3 py-3.25 active:opacity-70 ${idx > 0 ? 'border-border border-t' : ''}`}
              >
                <SafeImage
                  uri={getCategoryImageUrl(svc.image_url)}
                  width={52}
                  height={52}
                  borderRadius={12}
                />
                <View className="flex-1 gap-0.5">
                  <Text className="text-ink text-[14.5px] font-bold">
                    {svc.service_name}
                  </Text>
                  <Text className="text-muted text-xs">
                    {svc.duration_min} min · {svc.category}
                  </Text>
                </View>
                <Text className="text-ink mr-1.5 text-sm font-extrabold">
                  ৳{svc.price}
                </Text>
                <View
                  className={`h-6 w-6 items-center justify-center rounded-full border-[1.5px] ${
                    active
                      ? 'border-brand bg-brand'
                      : 'border-line bg-transparent'
                  }`}
                >
                  {active ? (
                    <Check size={13} color="#ffffff" strokeWidth={2.8} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          {salonServices.length > 4 ? (
            <Pressable
              onPress={() => setShowAllServices((v) => !v)}
              className="border-border items-center border-t py-2.75"
            >
              <Text className="text-brand text-[13px] font-bold">
                {showAllServices
                  ? 'Show less'
                  : `Show all ${salonServices.length} services`}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {salonBarbers.length > 0 ? (
          <>
            <View className="bg-bg h-2" />
            <View className="gap-2.5 p-4">
              <SectionHeader
                icon={<UserCheck size={15} color={p.brand} />}
                title="2. Preferred barber"
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-2"
              >
                <Chip
                  label="Any barber"
                  active={selectedBarberId === null}
                  icon={
                    <UserCheck
                      size={14}
                      color={selectedBarberId === null ? activeFg : p.muted}
                    />
                  }
                  onPress={() => {
                    setSelectedBarberId(null);
                    setStartTime(null);
                  }}
                />
                {salonBarbers.map((b) => {
                  const active = selectedBarberId === b.employee_id;
                  return (
                    <Chip
                      key={b.employee_id}
                      label={b.full_name}
                      active={active}
                      right={
                        b.review_count > 0 ? (
                          <View className="flex-row items-center gap-0.5 pl-0.5">
                            <Star size={11} color="#f59e0b" fill="#f59e0b" />
                            <Text
                              className={`text-[11px] font-bold ${
                                active ? 'text-on-ink' : 'text-ink-soft'
                              }`}
                            >
                              {b.rating.toFixed(1)}
                            </Text>
                          </View>
                        ) : undefined
                      }
                      onPress={() => {
                        setSelectedBarberId(active ? null : b.employee_id);
                        setStartTime(null);
                      }}
                    />
                  );
                })}
              </ScrollView>
            </View>
          </>
        ) : null}

        <View className="bg-bg h-2" />

        <View className="gap-4 p-4">
          <View className="gap-2.5">
            <SectionHeader
              icon={<Calendar size={15} color={p.brand} />}
              title={
                salonBarbers.length > 0 ? '3. Date & time' : '2. Date & time'
              }
            />
            <DateStrip
              dates={allowedDates}
              value={date}
              showSublabel
              onChange={(d) => {
                setDate(d);
                setStartTime(null);
                setErrorMsg(null);
              }}
            />
          </View>

          <View className="gap-2.5">
            <View className="flex-row items-center justify-between">
              <Text className="text-ink-soft text-[13px] font-bold">
                Start time
              </Text>
              <TimeModeToggle
                mode={timeMode}
                onChange={(m) => {
                  setTimeMode(m);
                  if (
                    m === 'clock' &&
                    !startTime &&
                    picked.length > 0 &&
                    !closed
                  ) {
                    setStartTime(defaultClockTime);
                  }
                }}
              />
            </View>

            {picked.length === 0 ? (
              <Text className="text-muted text-[12.5px]">
                Select a service above to see open times.
              </Text>
            ) : closed ? (
              <AlertBox type="err" message="Salon is closed on this day." />
            ) : timeMode === 'clock' ? (
              <TimePicker
                value={defaultClockTime}
                onChange={(t) => {
                  setErrorMsg(null);
                  setStartTime(t);
                }}
                durationMin={totalDuration}
                openingTime={salon.opening_time}
                closingTime={salon.closing_time}
              />
            ) : slots.length === 0 ? (
              <View className="gap-1.5 py-3.5">
                <Text className="text-muted text-[12.5px]">
                  No upcoming slots left on {formatReadableDate(date)}.
                </Text>
                {date === today ? (
                  <Pressable onPress={() => setDate(tomorrow)} hitSlop={6}>
                    <Text className="text-brand text-[12.5px] font-bold">
                      Check tomorrow’s slots →
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <SlotGrid
                slots={slots.map((s) => s.start_time)}
                value={startTime}
                tall
                onSelect={(t) => {
                  setErrorMsg(null);
                  setStartTime(t);
                }}
              />
            )}

            {hasOverlapError ? (
              <AlertBox
                type="err"
                message={
                  slotConflict?.reason ??
                  'Selected time overlaps with an existing booking.'
                }
              />
            ) : null}
          </View>

          {errorMsg && !hasOverlapError ? (
            <AlertBox
              type="err"
              message={errorMsg}
              onDismiss={() => setErrorMsg(null)}
            />
          ) : null}
        </View>
      </ScrollView>

      <View
        className="border-border bg-card absolute right-0 bottom-0 left-0 flex-row items-center gap-3.5 border-t px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
      >
        <View className="min-w-22.5">
          <Text className="text-ink text-[19px] font-extrabold">
            ৳{totalPrice}
          </Text>
          <Text className="text-muted text-[11.5px]">
            {picked.length === 0
              ? 'No service'
              : startTime
                ? `${totalDuration}m · ${formatTime12h(startTime)}`
                : `${picked.length} svc · ${totalDuration}m`}
          </Text>
        </View>
        <Button
          size="lg"
          className="flex-1"
          loading={submitting}
          disabled={hasOverlapError}
          title={
            hasOverlapError
              ? 'Change time'
              : role === 'customer'
                ? 'Request Booking'
                : 'Sign in to Book'
          }
          onPress={() => void submitRequest()}
        />
      </View>
    </View>
  );
}

const SectionHeader = ({
  icon,
  title,
  className = '',
}: {
  icon: React.ReactNode;
  title: string;
  className?: string;
}) => (
  <View className={`flex-row items-center gap-1.5 ${className}`}>
    {icon}
    <Text className="text-ink text-base font-extrabold">{title}</Text>
  </View>
);
