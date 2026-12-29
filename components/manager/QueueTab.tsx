import { Text, View } from 'react-native';
import { errorMessage } from '@/lib/api/client';
import { manageAppointment } from '@/lib/api/manager';
import {
  Button,
  CardGroup,
  EmptyRow,
  StatusBadge,
} from '@/components/ui/Primitives';
import { formatTimeRange } from '@/lib/format';
import { formatReadableDate } from '@/lib/scheduling';
import { useAppStore } from '@/store/appStore';
import type { Appointment } from '@/types/database';

export function QueueTab({
  salonId,
  today,
  queue,
  onNotice,
}: {
  salonId: string;
  today: string;
  queue: Appointment[];
  onNotice: (ok: boolean, text: string) => void;
}) {
  const employees = useAppStore((s) => s.employees);
  const customers = useAppStore((s) => s.managerCustomers);
  const refreshManager = useAppStore((s) => s.refreshManager);

  const updateStatus = async (
    appointment_id: string,
    queue_status: 'Arrived' | 'In Service' | 'Completed',
    msg: string,
  ) => {
    try {
      await manageAppointment({
        action: 'queue',
        appointment_id,
        queue_status,
      });
      await refreshManager(salonId);
      onNotice(true, msg);
    } catch (err) {
      onNotice(false, errorMessage(err));
    }
  };

  return (
    <CardGroup
      title={`Live Queue · ${formatReadableDate(today)}`}
      count={queue.length}
    >
      {queue.length === 0 ? (
        <EmptyRow text="No confirmed appointments in today’s queue." />
      ) : (
        queue.map((appt, idx) => {
          const qStatus = appt.queue_status ?? 'Waiting';
          const barber = employees.find(
            (e) => e.employee_id === appt.employee_id,
          );
          const cust = customers.find(
            (c) => c.customer_id === appt.customer_id,
          );
          return (
            <View
              key={appt.appointment_id}
              className={`gap-2.5 p-3.5 ${idx > 0 ? 'border-line border-t-[0.5px]' : ''}`}
            >
              <View className="flex-row items-center gap-2.75">
                <View className="bg-ink h-8.5 w-8.5 items-center justify-center rounded-[10px]">
                  <Text className="text-on-ink text-xs font-extrabold">
                    #{appt.queue_position}
                  </Text>
                </View>
                <View className="flex-1">
                  <View className="flex-row items-center gap-2">
                    <Text
                      numberOfLines={1}
                      className="text-ink text-sm font-bold"
                    >
                      {cust?.full_name ?? 'Client'}
                    </Text>
                    <StatusBadge status={qStatus} />
                  </View>
                  <Text numberOfLines={1} className="text-muted text-[11.5px]">
                    {formatTimeRange(appt.start_time, appt.end_time)} ·{' '}
                    {barber?.full_name ?? 'Unassigned'} · ~
                    {appt.estimated_wait_min ?? 0}m
                  </Text>
                </View>
              </View>
              {qStatus !== 'Completed' ? (
                <View className="flex-row gap-2 pt-0.5">
                  {qStatus === 'Waiting' ? (
                    <Button
                      title="Arrived"
                      variant="outline"
                      size="md"
                      className="flex-1 px-4"
                      onPress={() =>
                        void updateStatus(
                          appt.appointment_id,
                          'Arrived',
                          'Marked as arrived.',
                        )
                      }
                    />
                  ) : null}
                  {qStatus === 'Waiting' || qStatus === 'Arrived' ? (
                    <Button
                      title="Start"
                      variant="dark"
                      size="md"
                      className="flex-1 px-4"
                      onPress={() =>
                        void updateStatus(
                          appt.appointment_id,
                          'In Service',
                          'Service started.',
                        )
                      }
                    />
                  ) : null}
                  <Button
                    title="Complete"
                    variant="success"
                    size="md"
                    className="flex-1 px-4"
                    onPress={() =>
                      void updateStatus(
                        appt.appointment_id,
                        'Completed',
                        'Marked completed.',
                      )
                    }
                  />
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </CardGroup>
  );
}
