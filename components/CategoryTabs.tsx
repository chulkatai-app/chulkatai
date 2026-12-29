import { Pressable, ScrollView, Text, View } from 'react-native';
import { Droplets, Palette, Scissors, Store, User } from 'lucide-react-native';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';
import type { ServiceCategory } from '@/types/database';

export type NavCategoryTab = 'All' | ServiceCategory;

const TABS: Array<{ id: NavCategoryTab; label: string; Icon: typeof Store }> = [
  { id: 'All', label: 'All Salons', Icon: Store },
  { id: 'Haircut & Styling', label: 'Haircuts', Icon: Scissors },
  { id: 'Beard & Shave', label: 'Beard & Shave', Icon: User },
  { id: 'Facial & Skin Care', label: 'Facial & Skin', Icon: Droplets },
  { id: 'Hair Color & Henna', label: 'Hair Color', Icon: Palette },
];

export function CategoryTabs({
  activeTab,
  onChange,
}: {
  activeTab: NavCategoryTab;
  onChange: (tab: NavCategoryTab) => void;
}) {
  const p = usePalette(useAppStore((s) => s.theme));

  return (
    <View className="border-border bg-card border-b">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-4.5 px-4 pt-1"
      >
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <Pressable
              key={id}
              onPress={() => onChange(id)}
              className={`flex-row items-center gap-1.5 border-b-[2.5px] py-2.5 active:opacity-70 ${
                active ? 'border-ink' : 'border-transparent'
              }`}
            >
              <Icon
                size={15}
                color={active ? p.ink : p.muted}
                strokeWidth={active ? 2.3 : 1.9}
              />
              <Text
                className={`text-[12.5px] ${active ? 'text-ink font-extrabold' : 'text-muted font-semibold'}`}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
