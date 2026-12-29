import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Calendar,
  Check,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react-native';
import { BottomSheet } from '@/components/ui/BottomSheet';
import {
  DateStrip,
  SlotGrid,
  TimeModeToggle,
} from '@/components/ui/DateTimeControls';
import { SafeImage } from '@/components/ui/Primitives';
import { TimePicker } from '@/components/ui/TimePicker';
import {
  calculateAvailableSlots,
  formatReadableDate,
  formatTime12h,
  getAllowedBookingDates,
  getTodayISO,
  getUpcomingPresetTimes,
} from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';
import type { Salon } from '@/types/database';

export type SearchSelection = {
  query: string;
  salonId: string | null;
  serviceIds: string[];
  date: string;
  startTime: string | null;
};

type SearchTab = 'salon' | 'service' | 'time';
const SEARCH_TABS: SearchTab[] = ['salon', 'service', 'time'];

export function SearchPill({
  search,
  onChange,
  onOpenSalon,
}: {
  search: SearchSelection;
  onChange: (next: SearchSelection) => void;
  onOpenSalon: (salon: Salon, selection?: SearchSelection) => void;
}) {
  const theme = useAppStore((s) => s.theme);
  const salons = useAppStore((s) => s.salons);
  const services = useAppStore((s) => s.services);
  const employees = useAppStore((s) => s.employees);
  const appointments = useAppStore((s) => s.appointments);
  const p = usePalette(theme);
  const insets = useSafeAreaInsets();
  const bodyHeight = Math.min(
    390,
    Math.round(useWindowDimensions().height * 0.48),
  );

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SearchTab>('salon');
  const [timeMode, setTimeMode] = useState<'slots' | 'clock'>('slots');
  const [svcQ, setSvcQ] = useState('');
  const [showAllSvcs, setShowAllSvcs] = useState(false);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    },
    [],
  );

  const switchTab = (next: SearchTab) => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
    setTab(next);
  };

  const allowedDates = useMemo(() => getAllowedBookingDates(), []);
  const activeSalons = useMemo(
    () => salons.filter((s) => s.account_status === 'Active'),
    [salons],
  );
  const selectedSalon = useMemo(
    () => activeSalons.find((s) => s.salon_id === search.salonId) ?? null,
    [activeSalons, search.salonId],
  );

  const filteredSalons = useMemo(() => {
    if (!open) return [];
    const q = search.query.trim().toLowerCase();
    return q
      ? activeSalons.filter((s) =>
          `${s.salon_name} ${s.area} ${s.salon_address}`
            .toLowerCase()
            .includes(q),
        )
      : activeSalons;
  }, [open, activeSalons, search.query]);

  const servicePool = useMemo(() => {
    if (!open) return [];
    const base = selectedSalon
      ? services.filter(
          (sv) =>
            sv.salon_id === selectedSalon.salon_id && sv.status === 'Active',
        )
      : [
          ...new Map(
            services
              .filter((sv) => sv.status === 'Active')
              .map((sv) => [sv.service_name, sv]),
          ).values(),
        ];
    const q = svcQ.trim().toLowerCase();
    return q
      ? base.filter((sv) =>
          `${sv.service_name} ${sv.category}`.toLowerCase().includes(q),
        )
      : base;
  }, [open, services, selectedSalon, svcQ]);

  const visibleServices = useMemo(() => {
    if (showAllSvcs || svcQ.trim() || servicePool.length <= 5)
      return servicePool;
    const extras = servicePool
      .slice(5)
      .filter((s) => search.serviceIds.includes(s.service_id));
    return [...servicePool.slice(0, 5), ...extras];
  }, [servicePool, showAllSvcs, svcQ, search.serviceIds]);

  const totalDuration = useMemo(
    () =>
      services
        .filter((s) => search.serviceIds.includes(s.service_id))
        .reduce((sum, s) => sum + s.duration_min, 0) || 20,
    [services, search.serviceIds],
  );

  const timeSlots = useMemo(() => {
    if (!open) return [];
    return selectedSalon
      ? calculateAvailableSlots({
          salon: selectedSalon,
          date: search.date,
          durationMin: totalDuration,
          employees,
          appointments,
        }).map((s) => s.start_time)
      : getUpcomingPresetTimes(search.date);
  }, [
    open,
    selectedSalon,
    search.date,
    totalDuration,
    employees,
    appointments,
  ]);

  const countFor = (id: string) =>
    services.filter((s) => s.salon_id === id && s.status === 'Active').length;
  const hasFilters = Boolean(
    search.query.trim() ||
    search.salonId ||
    search.serviceIds.length ||
    search.startTime,
  );
  const isReadyToBook = Boolean(
    selectedSalon && (search.serviceIds.length || search.startTime),
  );
  const summary = [
    search.serviceIds.length
      ? `${search.serviceIds.length} service${search.serviceIds.length > 1 ? 's' : ''}`
      : 'Any service',
    search.startTime
      ? formatTime12h(search.startTime)
      : formatReadableDate(search.date),
  ].join(' · ');

  const clearAll = () => {
    setSvcQ('');
    setShowAllSvcs(false);
    setTimeMode('slots');
    onChange({
      query: '',
      salonId: null,
      serviceIds: [],
      date: getTodayISO(),
      startTime: null,
    });
    switchTab('salon');
  };

  const pickSalon = (salon: Salon | null) => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    setShowAllSvcs(false);
    onChange({
      ...search,
      salonId: salon?.salon_id ?? null,
      query: salon?.salon_name ?? '',
      serviceIds: [],
    });
    advanceTimer.current = setTimeout(() => setTab('service'), 120);
  };

  const toggleService = (id: string) =>
    onChange({
      ...search,
      serviceIds: search.serviceIds.includes(id)
        ? search.serviceIds.filter((x) => x !== id)
        : [...search.serviceIds, id],
    });

  return (
    <View className="px-4 pt-0.5 pb-2.5">
      <Pressable
        onPress={() => setOpen(true)}
        className="border-border bg-card elevation-xs dark:border-line dark:bg-subtle h-12 flex-row items-center gap-3 rounded-full border pr-1.75 pl-4.5 active:opacity-90"
      >
        <View className="flex-1">
          <Text numberOfLines={1} className="text-ink text-[13.5px] font-bold">
            {selectedSalon?.salon_name ??
              (search.query.trim() || 'Where to groom?')}
          </Text>
          <Text numberOfLines={1} className="text-muted mt-px text-[11px]">
            {summary}
          </Text>
        </View>
        {hasFilters ? (
          <Pressable
            hitSlop={8}
            onPress={(e) => {
              e.stopPropagation();
              clearAll();
            }}
            className="bg-card h-8 w-8 items-center justify-center rounded-full"
          >
            <X size={15} color={p.ink} />
          </Pressable>
        ) : (
          <View className="bg-brand h-8.5 w-8.5 items-center justify-center rounded-full">
            <Search size={15} color="#ffffff" strokeWidth={2.5} />
          </View>
        )}
      </Pressable>

      <BottomSheet
        visible={open}
        title="Search salons"
        borderedHeader
        onClose={() => setOpen(false)}
      >
        <View className="px-4 pt-3">
          <View className="bg-subtle flex-row rounded-[10px] p-0.75">
            {SEARCH_TABS.map((key) => {
              const active = tab === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => switchTab(key)}
                  className={`h-8.5 flex-1 items-center justify-center rounded-lg ${active ? 'bg-card' : ''}`}
                >
                  <Text
                    className={`text-[12.5px] capitalize ${active ? 'text-ink font-bold' : 'text-muted font-medium'}`}
                  >
                    {key}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <ScrollView
          style={{ height: bodyHeight }}
          contentContainerClassName="gap-2.5 p-4"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {tab === 'salon' ? (
            <>
              <SearchInput
                value={search.query}
                onChangeText={(t) =>
                  onChange({ ...search, query: t, salonId: null })
                }
                placeholder="Search salon or area"
              />
              <Pressable
                onPress={() => pickSalon(null)}
                className={`active:bg-brand-soft flex-row items-center gap-3 rounded-xl p-2.5 ${
                  !search.salonId ? 'bg-brand-soft' : ''
                }`}
              >
                <View className="bg-subtle h-10.5 w-10.5 items-center justify-center rounded-[10px]">
                  <Sparkles size={18} color={p.brand} />
                </View>
                <View className="flex-1">
                  <Text className="text-ink text-sm font-bold">All Salons</Text>
                  <Text className="text-muted text-xs">
                    Browse {activeSalons.length} salons
                  </Text>
                </View>
                {!search.salonId ? <Check size={16} color={p.brand} /> : null}
              </Pressable>

              {filteredSalons.map((salon) => {
                const active = search.salonId === salon.salon_id;
                return (
                  <Pressable
                    key={salon.salon_id}
                    onPress={() => pickSalon(salon)}
                    className={`active:bg-brand-soft flex-row items-center gap-3 rounded-xl p-2.5 ${
                      active ? 'bg-brand-soft' : ''
                    }`}
                  >
                    <SafeImage
                      uri={salon.salon_logo_url}
                      width={42}
                      height={42}
                      borderRadius={10}
                      useSalonFallback
                    />
                    <View className="flex-1">
                      <Text
                        numberOfLines={1}
                        className="text-ink text-sm font-bold"
                      >
                        {salon.salon_name}
                      </Text>
                      <View className="mt-px flex-row items-center gap-1">
                        <MapPin size={11} color={p.muted} />
                        <Text numberOfLines={1} className="text-muted text-xs">
                          {salon.area} · {countFor(salon.salon_id)} services
                        </Text>
                      </View>
                    </View>
                    {active ? <Check size={16} color={p.brand} /> : null}
                  </Pressable>
                );
              })}
            </>
          ) : tab === 'service' ? (
            <>
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-1">
                  <Text
                    numberOfLines={1}
                    className="text-ink text-sm font-bold"
                  >
                    {selectedSalon?.salon_name ?? 'Select service(s)'}
                  </Text>
                  <Text className="text-muted text-[11.5px]">
                    {search.serviceIds.length
                      ? `${search.serviceIds.length} selected`
                      : 'Pick services for price & time'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => switchTab('time')}
                  className="bg-ink rounded-full px-3.5 py-1.75"
                >
                  <Text className="text-on-ink text-xs font-bold">
                    Next: Time →
                  </Text>
                </Pressable>
              </View>

              <SearchInput
                value={svcQ}
                onChangeText={setSvcQ}
                placeholder="Filter e.g. Hair Cut, Beard, Facial…"
              />

              <View>
                {visibleServices.map((sv, idx) => {
                  const picked = search.serviceIds.includes(sv.service_id);
                  return (
                    <Pressable
                      key={sv.service_id}
                      onPress={() => toggleService(sv.service_id)}
                      className={`flex-row items-center justify-between px-1 py-3 ${
                        idx > 0 ? 'border-line border-t-[0.5px]' : ''
                      }`}
                    >
                      <View className="flex-1">
                        <Text className="text-ink text-sm font-semibold">
                          {sv.service_name}
                        </Text>
                        <Text className="text-muted text-[11.5px]">
                          ৳{sv.price} · {sv.duration_min} min
                        </Text>
                      </View>
                      <View
                        className={`h-5.5 w-5.5 items-center justify-center rounded-full border-[1.5px] ${
                          picked
                            ? 'border-brand bg-brand'
                            : 'border-line bg-transparent'
                        }`}
                      >
                        {picked ? (
                          <Check size={12} color="#ffffff" strokeWidth={2.8} />
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
                {!svcQ.trim() && servicePool.length > 5 ? (
                  <Pressable
                    onPress={() => setShowAllSvcs((v) => !v)}
                    className="border-line items-center border-t-[0.5px] py-2.75"
                  >
                    <Text className="text-brand text-[12.5px] font-bold">
                      {showAllSvcs
                        ? 'Show less'
                        : `View all ${servicePool.length} services`}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          ) : (
            <View className="gap-3.5">
              <View className="gap-2">
                <View className="flex-row items-center gap-1.5">
                  <Calendar size={14} color={p.brand} />
                  <Text className="text-ink text-[13.5px] font-bold">Date</Text>
                </View>
                <DateStrip
                  dates={allowedDates}
                  value={search.date}
                  onChange={(date) =>
                    onChange({ ...search, date, startTime: null })
                  }
                />
              </View>

              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-ink text-[13.5px] font-bold">Time</Text>
                <TimeModeToggle
                  mode={timeMode}
                  onChange={(m) => {
                    setTimeMode(m);
                    if (m === 'clock' && !search.startTime) {
                      onChange({
                        ...search,
                        startTime: timeSlots[0] ?? '10:00',
                      });
                    }
                  }}
                />
              </View>

              {timeMode === 'clock' ? (
                <TimePicker
                  value={search.startTime ?? timeSlots[0] ?? '10:00'}
                  onChange={(t) => onChange({ ...search, startTime: t })}
                  durationMin={totalDuration}
                  openingTime={selectedSalon?.opening_time}
                  closingTime={selectedSalon?.closing_time}
                />
              ) : (
                <SlotGrid
                  slots={timeSlots}
                  value={search.startTime}
                  onSelect={(slot) =>
                    onChange({
                      ...search,
                      startTime: search.startTime === slot ? null : slot,
                    })
                  }
                />
              )}
            </View>
          )}
        </ScrollView>

        <View
          className="border-line bg-card flex-row items-center justify-between border-t-[0.5px] px-4.5 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 16) }}
        >
          <Pressable onPress={clearAll} hitSlop={8}>
            <Text className="text-ink text-[13px] font-semibold underline">
              Clear all
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setOpen(false);
              if (selectedSalon) onOpenSalon(selectedSalon, search);
            }}
            className="bg-brand h-10.5 flex-row items-center gap-1.75 rounded-full px-5 active:opacity-85"
          >
            <Search size={14} color="#ffffff" strokeWidth={2.5} />
            <Text className="text-[13.5px] font-bold text-white">
              {isReadyToBook
                ? 'Book Now'
                : selectedSalon
                  ? 'Open Salon'
                  : 'Search'}
            </Text>
          </Pressable>
        </View>
      </BottomSheet>
    </View>
  );
}

const SearchInput = ({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
}) => {
  const p = usePalette(useAppStore((s) => s.theme));
  return (
    <View className="bg-subtle h-10.5 flex-row items-center gap-2 rounded-xl px-3">
      <Search size={15} color={p.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={p.muted}
        className="text-ink flex-1 text-[13.5px]"
      />
    </View>
  );
};
