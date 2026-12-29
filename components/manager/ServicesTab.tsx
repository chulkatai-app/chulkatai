import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Edit3, Plus } from 'lucide-react-native';
import {
  BASE_CATEGORIES,
  DEFAULT_CATEGORY_ID,
  resolveCategory,
} from '@/lib/api/catalog';
import { errorMessage } from '@/lib/api/client';
import { saveService } from '@/lib/api/manager';
import { getCategoryImageUrl } from '@/lib/api/storage';
import { BottomSheet } from '@/components/ui/BottomSheet';
import {
  Button,
  CardGroup,
  Chip,
  EmptyRow,
  Field,
  Input,
  SafeImage,
} from '@/components/ui/Primitives';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';
import type { Service } from '@/types/database';

export function ServicesTab({
  salonId,
  services,
  onNotice,
}: {
  salonId: string;
  services: Service[];
  onNotice: (ok: boolean, text: string) => void;
}) {
  const p = usePalette(useAppStore((s) => s.theme));
  const serviceCategories = useAppStore((s) => s.serviceCategories);
  const refreshManager = useAppStore((s) => s.refreshManager);

  const [editing, setEditing] = useState<Partial<Service> | null>(null);
  const [saving, setSaving] = useState(false);

  const catPool = serviceCategories.length
    ? serviceCategories
    : BASE_CATEGORIES;
  const activeCat = resolveCategory(
    catPool,
    editing?.category_id ?? DEFAULT_CATEGORY_ID,
    editing?.category,
  );

  const openNew = () => {
    const def = resolveCategory(catPool, DEFAULT_CATEGORY_ID);
    setEditing({
      service_name: '',
      description: '',
      category_id: def.category_id,
      category: def.parent_group,
      price: 100,
      duration_min: 20,
      status: 'Active',
    });
  };

  const submit = async () => {
    if (!editing?.service_name?.trim())
      return onNotice(false, 'Enter a service name.');
    setSaving(true);
    try {
      await saveService(salonId, {
        ...editing,
        service_name: editing.service_name.trim(),
        category_id: editing.category_id ?? DEFAULT_CATEGORY_ID,
        price: Number(editing.price) || 0,
        duration_min: Number(editing.duration_min) || 20,
      });
      await refreshManager(salonId);
      setEditing(null);
      onNotice(
        true,
        editing.service_id ? 'Service updated.' : 'Service added.',
      );
    } catch (err) {
      onNotice(false, errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <CardGroup
        title="Service Catalog"
        count={services.length}
        action={
          <Button
            title="Add"
            size="sm"
            icon={<Plus size={13} color="#ffffff" />}
            onPress={openNew}
          />
        }
      >
        {services.length === 0 ? (
          <EmptyRow text="No services yet. Tap Add to create one." />
        ) : (
          services.map((sv, idx) => (
            <Pressable
              key={sv.service_id}
              onPress={() => setEditing({ ...sv })}
              className={`active:bg-subtle flex-row items-center gap-3 px-3.5 py-3 ${
                idx > 0 ? 'border-line border-t-[0.5px]' : ''
              }`}
            >
              <SafeImage
                uri={getCategoryImageUrl(sv.image_url)}
                width={42}
                height={42}
                borderRadius={10}
              />
              <View className="flex-1">
                <Text className="text-ink text-sm font-bold">
                  {sv.service_name}
                </Text>
                <Text className="text-muted text-[11.5px]">
                  {sv.duration_min} min · {sv.category}
                </Text>
              </View>
              <Text className="text-ink mr-1 text-sm font-extrabold tabular-nums">
                ৳{sv.price}
              </Text>
              <Edit3 size={15} color={p.muted} />
            </Pressable>
          ))
        )}
      </CardGroup>

      <BottomSheet
        visible={Boolean(editing)}
        title={editing?.service_id ? 'Edit service' : 'New service'}
        maxHeight="86%"
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerClassName="gap-3 pb-1.5"
            >
              <View className="flex-row items-center gap-3 py-1">
                <SafeImage
                  uri={getCategoryImageUrl(activeCat.image_path)}
                  width={46}
                  height={46}
                  borderRadius={10}
                />
                <View className="flex-1">
                  <Text className="text-ink text-[13.5px] font-bold">
                    {activeCat.name}
                  </Text>
                  <Text className="text-muted text-[11.5px]">
                    Image follows selected category
                  </Text>
                </View>
              </View>
              <Field label="Service name">
                <Input
                  value={editing.service_name ?? ''}
                  onChangeText={(t) =>
                    setEditing({ ...editing, service_name: t })
                  }
                  placeholder="e.g. Classic Fade"
                />
              </Field>
              <View className="flex-row gap-2.5">
                <View className="flex-1">
                  <Field label="Price (৳)">
                    <Input
                      value={String(editing.price ?? '')}
                      onChangeText={(t) =>
                        setEditing({
                          ...editing,
                          price: Number(t.replace(/\D/g, '')) || 0,
                        })
                      }
                      keyboardType="number-pad"
                    />
                  </Field>
                </View>
                <View className="flex-1">
                  <Field label="Duration (min)">
                    <Input
                      value={String(editing.duration_min ?? '')}
                      onChangeText={(t) =>
                        setEditing({
                          ...editing,
                          duration_min: Number(t.replace(/\D/g, '')) || 0,
                        })
                      }
                      keyboardType="number-pad"
                    />
                  </Field>
                </View>
              </View>
              <Field label="Category">
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerClassName="gap-1.5"
                >
                  {catPool.map((c) => (
                    <Chip
                      key={c.category_id}
                      label={c.name}
                      active={editing.category_id === c.category_id}
                      onPress={() =>
                        setEditing({
                          ...editing,
                          category_id: c.category_id,
                          category: c.parent_group,
                        })
                      }
                    />
                  ))}
                </ScrollView>
              </Field>
            </ScrollView>
            <Button
              title={editing.service_id ? 'Save changes' : 'Add service'}
              size="lg"
              loading={saving}
              onPress={() => void submit()}
            />
          </>
        ) : null}
      </BottomSheet>
    </>
  );
}
