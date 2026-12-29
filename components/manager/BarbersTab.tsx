import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Plus, Star } from 'lucide-react-native';
import { errorMessage } from '@/lib/api/client';
import { addEmployee, toggleEmployeeStatus } from '@/lib/api/manager';
import {
  Button,
  CardGroup,
  EmptyRow,
  Input,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useAppStore } from '@/store/appStore';
import type { Employee } from '@/types/database';
import type { ConfirmState } from './RequestsTab';

export function BarbersTab({
  salonId,
  barbers,
  onNotice,
  onConfirm,
}: {
  salonId: string;
  barbers: Employee[];
  onNotice: (ok: boolean, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const refreshManager = useAppStore((s) => s.refreshManager);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const handleToggle = (b: Employee) => {
    const run = async () => {
      try {
        await toggleEmployeeStatus(b);
        await refreshManager(salonId);
        onNotice(true, `${b.full_name} status updated.`);
      } catch (err) {
        onNotice(false, errorMessage(err));
      }
    };
    if (b.status === 'Active') {
      onConfirm({
        title: `Set ${b.full_name} inactive?`,
        message:
          'Customers will no longer be able to select this barber for new bookings.',
        confirmLabel: 'Set inactive',
        onConfirm: () => void run(),
      });
    } else {
      void run();
    }
  };

  const handleAdd = async () => {
    try {
      await addEmployee(salonId, { full_name: name, contact_number: phone });
      await refreshManager(salonId);
      setName('');
      setPhone('');
      onNotice(true, 'New barber added.');
    } catch (err) {
      onNotice(false, errorMessage(err));
    }
  };

  return (
    <>
      <CardGroup title="Team Members" count={barbers.length}>
        {barbers.length === 0 ? (
          <EmptyRow text="No barbers added yet." />
        ) : (
          barbers.map((b, idx) => (
            <View
              key={b.employee_id}
              className={`flex-row items-center justify-between px-3.5 py-3.25 ${
                idx > 0 ? 'border-line border-t-[0.5px]' : ''
              }`}
            >
              <View className="flex-1 gap-0.5">
                <View className="flex-row items-center gap-2">
                  <Text className="text-ink text-sm font-bold">
                    {b.full_name}
                  </Text>
                  {b.review_count > 0 ? (
                    <View className="flex-row items-center gap-0.75">
                      <Star size={11.5} color="#f59e0b" fill="#f59e0b" />
                      <Text className="text-ink-soft text-[11.5px] font-bold">
                        {b.rating.toFixed(1)}
                      </Text>
                      <Text className="text-muted text-[11px]">
                        ({b.review_count})
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text className="text-muted text-xs">
                  {b.specialty || 'Barber'}
                  {b.contact_number ? ` · ${b.contact_number}` : ''}
                </Text>
              </View>
              <Pressable hitSlop={6} onPress={() => handleToggle(b)}>
                <StatusBadge status={b.status} />
              </Pressable>
            </View>
          ))
        )}
      </CardGroup>

      <View className="border-line bg-card gap-2.5 rounded-2xl border-[0.5px] p-3.75">
        <Text className="text-ink text-[14.5px] font-bold">Add New Barber</Text>
        <Input value={name} onChangeText={setName} placeholder="Full name" />
        <Input
          value={phone}
          onChangeText={setPhone}
          placeholder="Phone number (optional)"
          keyboardType="phone-pad"
        />
        <Button
          title="Add Barber"
          icon={<Plus size={14} color="#ffffff" />}
          onPress={() => void handleAdd()}
        />
      </View>
    </>
  );
}
