import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Host, TimePickerDialog } from '@expo/ui/jetpack-compose';
import { Clock } from 'lucide-react-native';
import { formatTime12h, minutesToTime, timeToMinutes } from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

const pad = (n: number) => String(n).padStart(2, '0');
const to12h = (hhmm: string) => {
  const [h = 10, m = 0] = hhmm
    .split(':')
    .map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
  return {
    hour12: h % 12 || 12,
    minute: m,
    period: (h >= 12 ? 'PM' : 'AM') as 'AM' | 'PM',
  };
};
const from12h = (h12: number, min: number, period: 'AM' | 'PM') =>
  `${pad((h12 % 12) + (period === 'PM' ? 12 : 0))}:${pad(((min % 60) + 60) % 60)}`;

export function TimePicker({
  value,
  onChange,
  durationMin,
  openingTime,
  closingTime,
}: {
  value: string;
  onChange: (hhmm: string) => void;
  durationMin?: number;
  openingTime?: string;
  closingTime?: string;
}) {
  const theme = useAppStore((s) => s.theme);
  const p = usePalette(theme);
  const [open, setOpen] = useState(false);

  const initialDateISO = useMemo(() => {
    const [h = 10, m = 0] = value.split(':').map(Number);
    const d = new Date();
    d.setHours(Number.isFinite(h) ? h : 10, Number.isFinite(m) ? m : 0, 0, 0);
    return d.toISOString();
  }, [value]);

  const hoursLabel =
    openingTime && closingTime
      ? `Open ${formatTime12h(openingTime)}–${formatTime12h(closingTime)}`
      : '';
  const subtitle = durationMin
    ? `Ends ${formatTime12h(minutesToTime(timeToMinutes(value) + durationMin))}${hoursLabel ? ` · ${hoursLabel}` : ''}`
    : hoursLabel || 'Tap to open clock';

  if (Platform.OS === 'android') {
    return (
      <View>
        <Pressable
          onPress={() => setOpen(true)}
          className="border-border bg-subtle flex-row items-center justify-between rounded-[14px] border px-3.5 py-3 active:opacity-80"
        >
          <View className="flex-row items-center gap-2.75">
            <View className="bg-brand-soft h-9.5 w-9.5 items-center justify-center rounded-[11px]">
              <Clock size={18} color={p.brand} />
            </View>
            <View>
              <Text className="text-ink text-[17px] font-extrabold tabular-nums">
                {formatTime12h(value)}
              </Text>
              <Text className="text-muted text-[11.5px]">{subtitle}</Text>
            </View>
          </View>
          <Text className="text-brand text-[12.5px] font-bold">Pick time</Text>
        </Pressable>

        {open ? (
          <Host
            colorScheme={theme}
            seedColor={p.brand}
            style={{ width: 0, height: 0 }}
          >
            <TimePickerDialog
              initialDate={initialDateISO}
              variant="picker"
              showVariantToggle
              is24Hour={false}
              confirmButtonLabel="Set time"
              dismissButtonLabel="Cancel"
              color={p.brand}
              elementColors={{
                containerColor: p.card,
                clockDialColor: p.subtle,
                clockDialSelectedContentColor: '#ffffff',
                clockDialContentColor: p.ink,
                selectorColor: p.brand,
                timeSelectorSelectedContainerColor: p.brandSoft,
                timeSelectorSelectedContentColor: p.brand,
                timeSelectorContainerColor: p.subtle,
                timeSelectorContentColor: p.ink,
                periodSelectorBorderColor: p.line,
                periodSelectorSelectedContainerColor: p.brandSoft,
                periodSelectorSelectedContentColor: p.brand,
                periodSelectorContainerColor: p.card,
                periodSelectorContentColor: p.muted,
              }}
              onDateSelected={(d) => {
                setOpen(false);
                onChange(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
              }}
              onDismissRequest={() => setOpen(false)}
            />
          </Host>
        ) : null}
      </View>
    );
  }

  const { hour12, minute, period } = to12h(value);
  const snappedMin = (Math.round(minute / 5) * 5) % 60;

  return (
    <View className="gap-2.5">
      <View className="flex-row items-center justify-between">
        <Text className="text-ink text-[22px] font-extrabold tabular-nums">
          {formatTime12h(value)}
        </Text>
        <View className="bg-subtle flex-row rounded-[9px] p-0.5">
          {(['AM', 'PM'] as const).map((ap) => {
            const active = period === ap;
            return (
              <Pressable
                key={ap}
                onPress={() => onChange(from12h(hour12, minute, ap))}
                className={`rounded-[7px] px-2.75 py-1.25 ${active ? 'bg-ink' : ''}`}
              >
                <Text
                  className={`text-[11.5px] font-bold ${active ? 'text-on-ink' : 'text-muted'}`}
                >
                  {ap}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <ChipStrip
        values={HOURS}
        selected={hour12}
        onSelect={(h) => onChange(from12h(h, minute, period))}
      />
      <ChipStrip
        values={MINUTES}
        selected={snappedMin}
        format={pad}
        onSelect={(m) => onChange(from12h(hour12, m, period))}
      />
    </View>
  );
}

function ChipStrip({
  values,
  selected,
  format = String,
  onSelect,
}: {
  values: number[];
  selected: number;
  format?: (n: number) => string;
  onSelect: (n: number) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-1.5"
    >
      {values.map((v) => {
        const active = v === selected;
        return (
          <Pressable
            key={v}
            onPress={() => onSelect(v)}
            className={`h-8.5 w-10 items-center justify-center rounded-[9px] ${active ? 'bg-brand' : 'bg-subtle'}`}
          >
            <Text
              className={`text-[13px] font-bold ${active ? 'text-white' : 'text-ink'}`}
            >
              {format(v)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
