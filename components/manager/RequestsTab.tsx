import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { CalendarClock, Check, Lock, X } from 'lucide-react-native';
import { manageAppointment } from '@/lib/api/manager';
import { errorMessage } from '@/lib/api/client';
import {
  Button,
  CardGroup,
  Chip,
  EmptyRow,
  StatusBadge,
} from '@/components/ui/Primitives';
import { formatTimeRange, serviceNamesFor } from '@/lib/format';
import { formatReadableDate, formatTime12h } from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';
import type { Appointment, Employee } from '@/types/database';

export type ConfirmState = {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
};

const dividerCls = (idx: number) =>
  idx > 0 ? 'border-t-[0.5px] border-line' : '';

export function RequestsTab({
  salonId,
  pending,
  active,
  barbers,
  onNotice,
  onConfirm,
  onReschedule,
}: {
  salonId: string;
  pending: Appointment[];
  active: Appointment[];
  barbers: Employee[];
  onNotice: (ok: boolean, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
  onReschedule: (appt: Appointment) => void;
}) {
  const p = usePalette(useAppStore((s) => s.theme));
  const customers = useAppStore((s) => s.managerCustomers);
  const services = useAppStore((s) => s.services);
  const refreshManager = useAppStore((s) => s.refreshManager);
  const [pickedBarbers, setPickedBarbers] = useState<Record<string, string>>(
    {},
  );

  const activeBarbers = barbers.filter((b) => b.status === 'Active');
  const activeFg = p.isDark ? '#18191d' : '#ffffff';
  const custName = (id: string) =>
    customers.find((c) => c.customer_id === id)?.full_name ?? 'Customer';

  const runAction = async (
    input: Parameters<typeof manageAppointment>[0],
    successText: string,
  ) => {
    try {
      await manageAppointment(input);
      await refreshManager(salonId);
      onNotice(true, successText);
    } catch (err) {
      onNotice(false, errorMessage(err));
    }
  };

  return (
    <>
      <CardGroup title="Incoming & Pending" count={pending.length}>
        {pending.length === 0 ? (
          <EmptyRow text="No pending booking requests." />
        ) : (
          pending.map((appt, idx) => {
            const name = custName(appt.customer_id);
            const isResched = appt.status === 'Rescheduled';
            const svcs = serviceNamesFor(appt.service_ids, services);
            const locked = Boolean(appt.employee_id) || isResched;
            const assignedId =
              appt.employee_id ?? pickedBarbers[appt.appointment_id] ?? '';
            const assignedBarber = barbers.find(
              (b) => b.employee_id === assignedId,
            );

            return (
              <View
                key={appt.appointment_id}
                className={`gap-2.5 p-3.5 ${dividerCls(idx)}`}
              >
                <View className="flex-row justify-between gap-2.5">
                  <View className="flex-1 gap-0.5">
                    <View className="flex-row flex-wrap items-center gap-1.5">
                      <Text className="text-ink text-[14.5px] font-bold">
                        {name}
                      </Text>
                      <StatusBadge
                        status={appt.status}
                        label={isResched ? 'Rescheduled' : 'Pending'}
                      />
                    </View>
                    <Text className="text-muted text-xs">
                      {formatReadableDate(appt.appointment_date)} ·{' '}
                      {formatTimeRange(appt.start_time, appt.end_time)}
                    </Text>
                    {svcs.length > 0 ? (
                      <Text className="text-ink-soft text-xs">
                        {svcs.join(', ')}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="text-ink text-[14.5px] font-extrabold tabular-nums">
                    ৳{appt.total_price}
                  </Text>
                </View>

                {locked ? (
                  <View className="flex-row items-center gap-1.25">
                    <Lock size={12.5} color={p.muted} />
                    <Text className="text-muted text-xs">
                      {assignedBarber?.full_name ?? 'Locked'}
                    </Text>
                  </View>
                ) : activeBarbers.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerClassName="gap-1.5"
                  >
                    {activeBarbers.map((b) => (
                      <Chip
                        key={b.employee_id}
                        label={b.full_name}
                        active={assignedId === b.employee_id}
                        size="sm"
                        onPress={() =>
                          setPickedBarbers((prev) => ({
                            ...prev,
                            [appt.appointment_id]: b.employee_id,
                          }))
                        }
                      />
                    ))}
                  </ScrollView>
                ) : null}

                <View className="flex-row flex-wrap gap-2">
                  {!isResched ? (
                    <>
                      <Button
                        title="Confirm"
                        variant="dark"
                        size="sm"
                        icon={<Check size={13} color={activeFg} />}
                        onPress={() => {
                          if (!assignedId)
                            return onNotice(
                              false,
                              'Select a barber before confirming.',
                            );
                          void runAction(
                            {
                              action: 'confirm',
                              appointment_id: appt.appointment_id,
                              employee_id: assignedId,
                            },
                            'Confirmed and added to queue.',
                          );
                        }}
                      />
                      <Button
                        title="Reschedule"
                        variant="outline"
                        size="sm"
                        icon={<CalendarClock size={13} color={p.ink} />}
                        onPress={() => onReschedule(appt)}
                      />
                    </>
                  ) : null}
                  <Button
                    title={isResched ? 'Cancel' : 'Decline'}
                    variant="danger"
                    size="sm"
                    icon={
                      <X size={13} color={p.isDark ? '#fb7185' : '#be123c'} />
                    }
                    onPress={() =>
                      onConfirm({
                        title: isResched
                          ? 'Cancel booking?'
                          : 'Decline request?',
                        message: isResched
                          ? `Cancel ${name}’s rescheduled booking and notify them?`
                          : `Decline ${name}’s booking request and notify them?`,
                        confirmLabel: isResched ? 'Cancel booking' : 'Decline',
                        onConfirm: () =>
                          void runAction(
                            {
                              action: isResched ? 'cancel' : 'reject',
                              appointment_id: appt.appointment_id,
                              reason: 'Requested slot unavailable',
                            },
                            'Updated and customer notified.',
                          ),
                      })
                    }
                  />
                </View>
              </View>
            );
          })
        )}
      </CardGroup>

      <CardGroup title="Confirmed & Active" count={active.length}>
        {active.length === 0 ? (
          <EmptyRow text="No confirmed appointments yet." />
        ) : (
          active.map((appt, idx) => {
            const name = custName(appt.customer_id);
            const barberName =
              barbers.find((b) => b.employee_id === appt.employee_id)
                ?.full_name ?? 'Assigned';
            return (
              <View
                key={appt.appointment_id}
                className={`gap-1.75 p-3.5 ${dividerCls(idx)}`}
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-ink text-sm font-bold">
                    {name} · ৳{appt.total_price}
                  </Text>
                  <StatusBadge status={appt.status} />
                </View>
                <Text className="text-muted text-xs">
                  {formatReadableDate(appt.appointment_date)} ·{' '}
                  {formatTimeRange(appt.start_time, appt.end_time)}
                </Text>
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-1.25">
                    <Lock size={12.5} color={p.muted} />
                    <Text className="text-muted text-xs">{barberName}</Text>
                  </View>
                  <Button
                    title="Cancel booking"
                    variant="danger"
                    size="sm"
                    onPress={() =>
                      onConfirm({
                        title: 'Cancel confirmed booking?',
                        message: `Cancel ${name}’s confirmed slot (${formatTime12h(appt.start_time)})? They will be notified immediately.`,
                        confirmLabel: 'Cancel booking',
                        onConfirm: () =>
                          void runAction(
                            {
                              action: 'cancel',
                              appointment_id: appt.appointment_id,
                              reason: 'Barber unavailable due to emergency',
                            },
                            'Appointment cancelled.',
                          ),
                      })
                    }
                  />
                </View>
              </View>
            );
          })
        )}
      </CardGroup>
    </>
  );
}
