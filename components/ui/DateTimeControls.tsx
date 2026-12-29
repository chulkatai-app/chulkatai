import { Pressable, Text, View } from 'react-native';
import { Clock, Sparkles } from 'lucide-react-native';
import { formatTime12h } from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';

export type DateOption = { iso: string; label: string; sublabel: string };

export function DateStrip({
  dates,
  value,
  onChange,
  showSublabel = false,
}: {
  dates: DateOption[];
  value: string;
  onChange: (iso: string) => void;
  showSublabel?: boolean;
}) {
  return (
    <View className="bg-subtle flex-row rounded-xl p-0.75">
      {dates.map((d) => {
        const active = value === d.iso;
        return (
          <Pressable
            key={d.iso}
            onPress={() => onChange(d.iso)}
            className={`flex-1 items-center rounded-[9px] py-2 ${active ? 'bg-card' : ''}`}
          >
            <Text
              className={`${showSublabel ? 'text-[12.5px] font-bold' : 'text-xs'} ${
                active
                  ? showSublabel
                    ? 'text-ink'
                    : 'text-ink font-bold'
                  : showSublabel
                    ? 'text-muted'
                    : 'text-muted font-medium'
              }`}
            >
              {d.label}
            </Text>
            {showSublabel ? (
              <Text
                className={`mt-px text-[10.5px] ${active ? 'text-ink-soft' : 'text-muted'}`}
              >
                {d.sublabel.replace(/^[^,]+,\s*/, '')}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function TimeModeToggle({
  mode,
  onChange,
}: {
  mode: 'slots' | 'clock';
  onChange: (mode: 'slots' | 'clock') => void;
}) {
  const p = usePalette(useAppStore((s) => s.theme));
  return (
    <View className="bg-subtle flex-row rounded-[9px] p-0.5">
      {(['slots', 'clock'] as const).map((m) => {
        const active = mode === m;
        const Icon = m === 'slots' ? Sparkles : Clock;
        return (
          <Pressable
            key={m}
            onPress={() => onChange(m)}
            className={`flex-row items-center gap-1 rounded-[7px] px-2.5 py-1.25 ${active ? 'bg-card' : ''}`}
          >
            <Icon size={12} color={active ? p.ink : p.muted} />
            <Text
              className={`text-[11.5px] font-bold ${active ? 'text-ink' : 'text-muted'}`}
            >
              {m === 'slots' ? 'Suggested' : 'Clock'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SlotGrid({
  slots,
  value,
  onSelect,
  tall = false,
}: {
  slots: string[];
  value: string | null;
  onSelect: (time: string) => void;
  tall?: boolean;
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {slots.map((slot) => {
        const active = value === slot;
        return (
          <Pressable
            key={slot}
            onPress={() => onSelect(slot)}
            className={`w-[31.5%] items-center justify-center ${
              tall ? 'h-10.5 rounded-[11px]' : 'h-9.5 rounded-[10px]'
            } ${active ? 'bg-brand' : 'bg-subtle'}`}
          >
            <Text
              className={`${tall ? 'text-[12.5px]' : 'text-xs'} font-bold ${active ? 'text-white' : 'text-ink'}`}
            >
              {formatTime12h(slot)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
