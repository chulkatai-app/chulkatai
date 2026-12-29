import type { ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';

export function BottomSheet({
  visible,
  title,
  onClose,
  maxHeight,
  borderedHeader = false,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  maxHeight?: `${number}%`;
  borderedHeader?: boolean;
  children: ReactNode;
}) {
  const p = usePalette(useAppStore((s) => s.theme));
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end">
        <Pressable className="absolute inset-0 bg-black/40" onPress={onClose} />
        <View
          className="bg-card overflow-hidden rounded-t-[22px]"
          style={{
            maxHeight,
            ...(borderedHeader
              ? {}
              : {
                  paddingHorizontal: 18,
                  paddingTop: 16,
                  gap: 14,
                  paddingBottom: Math.max(insets.bottom, 18),
                }),
          }}
        >
          <View
            className={`flex-row items-center justify-between ${
              borderedHeader ? 'border-line border-b-[0.5px] px-4.5 py-3.5' : ''
            }`}
          >
            <Text className="text-ink text-base font-bold">{title}</Text>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              className={
                borderedHeader
                  ? 'bg-subtle h-7.5 w-7.5 items-center justify-center rounded-full'
                  : ''
              }
            >
              <X
                size={borderedHeader ? 16 : 18}
                color={borderedHeader ? p.ink : p.muted}
              />
            </Pressable>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}
