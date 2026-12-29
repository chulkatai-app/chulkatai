import { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { ArrowRight, Heart, Scissors } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CategoryTabs, type NavCategoryTab } from '@/components/CategoryTabs';
import { Header } from '@/components/Header';
import { SalonCard } from '@/components/SalonCard';
import { SearchPill, type SearchSelection } from '@/components/SearchPill';
import { Button } from '@/components/ui/Primitives';
import { getTodayISO } from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';
import type { Salon } from '@/types/database';

const HERO_IMG = require('../../assets/chulkatai-hero.png');

const emptySearch = (): SearchSelection => ({
  query: '',
  salonId: null,
  serviceIds: [],
  date: getTodayISO(),
  startTime: null,
});

export default function ExploreScreen() {
  const theme = useAppStore((s) => s.theme);
  const role = useAppStore((s) => s.session.role);
  const salons = useAppStore((s) => s.salons);
  const services = useAppStore((s) => s.services);
  const salonQueueCounts = useAppStore((s) => s.salonQueueCounts);
  const favoriteSalonIds = useAppStore((s) => s.favoriteSalonIds);
  const detectedArea = useAppStore((s) => s.detectedArea);
  const refreshCatalog = useAppStore((s) => s.refreshCatalog);
  const p = usePalette(theme);

  const [activeTab, setActiveTab] = useState<NavCategoryTab>('All');
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [search, setSearch] = useState<SearchSelection>(emptySearch);
  const [refreshing, setRefreshing] = useState(false);

  const activeSalons = useMemo(
    () => salons.filter((s) => s.account_status === 'Active'),
    [salons],
  );

  const statsFor = (salonId: string) => {
    const svcs = services.filter(
      (s) => s.salon_id === salonId && s.status === 'Active',
    );
    return {
      minPrice: svcs.length > 0 ? Math.min(...svcs.map((s) => s.price)) : 60,
      activeQueueCount: salonQueueCounts[salonId] ?? 0,
    };
  };

  const filtered = useMemo(() => {
    const q = search.query.trim().toLowerCase();
    const wantedNames = search.serviceIds.length
      ? new Set(
          search.serviceIds
            .map(
              (id) => services.find((x) => x.service_id === id)?.service_name,
            )
            .filter(Boolean),
        )
      : null;

    return activeSalons.filter((salon) => {
      if (showSavedOnly && !favoriteSalonIds.includes(salon.salon_id))
        return false;
      if (search.salonId && salon.salon_id !== search.salonId) return false;
      const svcs = services.filter(
        (sv) => sv.salon_id === salon.salon_id && sv.status === 'Active',
      );
      if (activeTab !== 'All' && !svcs.some((sv) => sv.category === activeTab))
        return false;
      if (wantedNames && !svcs.some((sv) => wantedNames.has(sv.service_name)))
        return false;
      if (q && !search.salonId) {
        const hay =
          `${salon.salon_name} ${salon.area} ${salon.salon_address} ${svcs.map((sv) => sv.service_name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    activeSalons,
    services,
    favoriteSalonIds,
    activeTab,
    search,
    showSavedOnly,
  ]);

  const topRated = useMemo(
    () => [...activeSalons].sort((a, b) => b.rating - a.rating),
    [activeSalons],
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshCatalog();
    } finally {
      setRefreshing(false);
    }
  };

  const openSalon = (salon: Salon, sel?: SearchSelection) =>
    router.push({
      pathname: '/salon/[id]',
      params: {
        id: salon.salon_id,
        ...(sel?.serviceIds.length
          ? { serviceIds: sel.serviceIds.join(',') }
          : {}),
        ...(sel?.date ? { date: sel.date } : {}),
        ...(sel?.startTime ? { startTime: sel.startTime } : {}),
      },
    });

  const openAuth = (targetRole: 'customer' | 'manager' = 'customer') =>
    router.push({ pathname: '/auth', params: { role: targetRole } });

  const resetHome = () => {
    setActiveTab('All');
    setShowSavedOnly(false);
    setSearch(emptySearch());
  };

  if (role === 'manager') return <Redirect href="/(tabs)/manager" />;

  const isFiltered =
    showSavedOnly ||
    activeTab !== 'All' ||
    search.query.trim().length > 0 ||
    Boolean(search.salonId) ||
    search.serviceIds.length > 0;
  const isGuest = role === 'guest';

  return (
    <SafeAreaView edges={['top']} className="bg-card flex-1">
      <View className="bg-card">
        <Header
          showSavedOnly={showSavedOnly}
          onToggleSavedOnly={() => setShowSavedOnly((v) => !v)}
          onLogoPress={resetHome}
        />
        <SearchPill
          search={search}
          onChange={setSearch}
          onOpenSalon={openSalon}
        />
        <CategoryTabs activeTab={activeTab} onChange={setActiveTab} />
      </View>

      <ScrollView
        className="bg-bg flex-1"
        contentContainerClassName="gap-6 py-4.5 pb-7.5"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={p.brand}
          />
        }
      >
        {showSavedOnly ? (
          <View className="bg-brand-soft mx-4 flex-row items-center justify-between rounded-xl px-3.5 py-2.5">
            <View className="flex-row items-center gap-1.75">
              <Heart size={14} color={p.brand} fill={p.brand} />
              <Text className="text-brand text-[12.5px] font-bold">
                Saved salons only
              </Text>
            </View>
            <Pressable onPress={() => setShowSavedOnly(false)} hitSlop={8}>
              <Text className="text-ink text-xs font-bold">Show all</Text>
            </Pressable>
          </View>
        ) : null}

        {isFiltered ? (
          <View className="gap-4 px-4">
            <Text className="text-ink text-lg font-extrabold">
              {filtered.length} {filtered.length === 1 ? 'salon' : 'salons'}{' '}
              available
              {activeTab !== 'All' ? ` for ${activeTab}` : ''}
            </Text>
            {filtered.length === 0 ? (
              <View className="border-border bg-card items-center gap-1.5 rounded-[20px] border p-8">
                <Scissors size={24} color={p.brand} />
                <Text className="text-ink text-sm font-bold">
                  No matching salons found
                </Text>
                <Text className="text-muted text-center text-xs">
                  Try clearing a filter or switching back to All Salons.
                </Text>
              </View>
            ) : (
              filtered.map((salon) => (
                <SalonCard
                  key={salon.salon_id}
                  salon={salon}
                  {...statsFor(salon.salon_id)}
                  onPress={() => openSalon(salon)}
                  onRequireAuth={() => openAuth('customer')}
                />
              ))
            )}
          </View>
        ) : (
          <View className="gap-6">
            <View className="gap-3">
              <Text className="text-ink px-4 text-[19px] font-extrabold tracking-[-0.3px]">
                {detectedArea
                  ? `Salons near ${detectedArea}`
                  : 'Available Salons'}
              </Text>
              {activeSalons.length === 0 ? (
                <View className="px-4">
                  <View className="border-border bg-card items-center gap-2.5 rounded-[20px] border p-6">
                    <Text className="text-ink text-sm font-bold">
                      No salons published yet
                    </Text>
                    <Button
                      title="Open Salon Manager Portal"
                      onPress={() => openAuth('manager')}
                    />
                  </View>
                </View>
              ) : (
                <SalonCarousel
                  salons={activeSalons}
                  statsFor={statsFor}
                  onOpen={openSalon}
                  onRequireAuth={() => openAuth('customer')}
                />
              )}
            </View>

            {topRated.length > 0 ? (
              <View className="gap-3">
                <View className="flex-row items-center gap-2 px-4">
                  <Text className="text-ink text-[19px] font-extrabold tracking-[-0.3px]">
                    Top rated grooming studios
                  </Text>
                  <View className="bg-subtle h-6 w-6 items-center justify-center rounded-full">
                    <ArrowRight size={13} color={p.ink} />
                  </View>
                </View>
                <SalonCarousel
                  salons={topRated}
                  statsFor={statsFor}
                  onOpen={openSalon}
                  onRequireAuth={() => openAuth('customer')}
                />
              </View>
            ) : null}

            {/* Hero Banner — exact 2658:984 aspect ratio (0% crop/overflow) + text/action below */}
            <View style={{ paddingHorizontal: 16 }}>
              <View
                style={{
                  backgroundColor: p.card,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: p.border,
                  overflow: 'hidden',
                }}
              >
                <Image
                  source={HERO_IMG}
                  style={{ width: '100%', aspectRatio: 2658 / 984 }}
                  contentFit="cover"
                />
                <View style={{ padding: 18, gap: 5 }}>
                  <Text
                    style={{
                      color: p.brand,
                      fontSize: 10.5,
                      fontWeight: '800',
                      letterSpacing: 0.7,
                      textTransform: 'uppercase',
                    }}
                  >
                    {isGuest ? 'For Salon Owners' : 'Mobile Experience'}
                  </Text>
                  <Text
                    style={{
                      color: p.ink,
                      fontSize: 19,
                      fontWeight: '800',
                      letterSpacing: -0.3,
                    }}
                  >
                    {isGuest
                      ? 'Own a Salon? Go live on CHULKATAI'
                      : 'Skip the wait with CHULKATAI'}
                  </Text>
                  <Text
                    style={{ color: p.muted, fontSize: 12.5, lineHeight: 18 }}
                  >
                    {isGuest
                      ? 'Set up your profile, add services, manage barbers, and confirm bookings in real time.'
                      : 'Pick your barber, lock your time slot, and follow your live queue position in real time.'}
                  </Text>
                  {isGuest ? (
                    <View style={{ marginTop: 8, alignSelf: 'flex-start' }}>
                      <Button
                        title="Open Salon Manager Portal"
                        onPress={() => openAuth('manager')}
                      />
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const SalonCarousel = ({
  salons,
  statsFor,
  onOpen,
  onRequireAuth,
}: {
  salons: Salon[];
  statsFor: (id: string) => { minPrice: number; activeQueueCount: number };
  onOpen: (salon: Salon) => void;
  onRequireAuth: () => void;
}) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    decelerationRate="fast"
    snapToInterval={248}
    contentContainerClassName="gap-3 px-4"
  >
    {salons.map((salon) => (
      <SalonCard
        key={salon.salon_id}
        salon={salon}
        width={236}
        {...statsFor(salon.salon_id)}
        onPress={() => onOpen(salon)}
        onRequireAuth={onRequireAuth}
      />
    ))}
  </ScrollView>
);
