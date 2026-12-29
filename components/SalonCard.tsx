import { Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Heart, Star, Users } from 'lucide-react-native';
import { SafeImage } from '@/components/ui/Primitives';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';
import type { Salon } from '@/types/database';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const ease = Easing.out(Easing.cubic);

export function SalonCard({
  salon,
  minPrice,
  activeQueueCount,
  width,
  onPress,
  onRequireAuth,
}: {
  salon: Salon;
  minPrice: number;
  activeQueueCount: number;
  width?: number | `${number}%`;
  onPress: () => void;
  onRequireAuth: () => void;
}) {
  const theme = useAppStore((s) => s.theme);
  const role = useAppStore((s) => s.session.role);
  const favoriteSalonIds = useAppStore((s) => s.favoriteSalonIds);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const p = usePalette(theme);

  const canFav = role === 'customer';
  const showFav = role !== 'manager';
  const isFav = canFav && favoriteSalonIds.includes(salon.salon_id);
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  const pressTo = (to: number, duration: number) => {
    scale.value = withTiming(to, { duration, easing: ease });
  };

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => pressTo(0.985, 90)}
      onPressOut={() => pressTo(1, 140)}
      className="gap-1.75"
      style={[{ width: width ?? '100%' }, animStyle]}
    >
      <View className="bg-subtle relative aspect-[16/10] w-full overflow-hidden rounded-2xl">
        <SafeImage
          uri={salon.salon_logo_url}
          height="100%"
          borderRadius={16}
          useSalonFallback
        />
        {salon.badge ? (
          <View className="elevation-xs absolute top-2.5 left-2.5 rounded-full bg-white/95 px-2.5 py-0.75">
            <Text className="text-[10.5px] font-bold text-[#222222]">
              {salon.badge}
            </Text>
          </View>
        ) : null}
        {showFav ? (
          <Pressable
            hitSlop={8}
            onPress={(e) => {
              e.stopPropagation();
              if (!canFav) return onRequireAuth();
              toggleFavorite(salon.salon_id);
            }}
            className="absolute top-2.5 right-2.5 h-8 w-8 items-center justify-center rounded-full bg-black/50 active:scale-110"
          >
            <Heart
              size={16}
              color={isFav ? p.brand : '#ffffff'}
              fill={isFav ? p.brand : 'transparent'}
            />
          </Pressable>
        ) : null}
        <View className="absolute bottom-2 left-2.5 flex-row items-center gap-1 rounded-full bg-black/70 px-2.5 py-[3.5px]">
          <Users size={11} color="#fda4af" />
          <Text className="text-[10px] font-semibold text-white">
            {activeQueueCount === 0
              ? 'No wait'
              : `${activeQueueCount} in queue`}
          </Text>
        </View>
      </View>

      <View className="gap-0.5 pt-px">
        <View className="flex-row items-center justify-between gap-2">
          <Text
            numberOfLines={1}
            className="text-ink flex-1 text-[14.5px] font-bold"
          >
            {salon.salon_name}
          </Text>
          <View className="flex-row items-center gap-0.75">
            <Star size={12.5} color="#f59e0b" fill="#f59e0b" />
            <Text className="text-ink text-[12.5px] font-semibold">
              {(salon.rating ?? 0).toFixed(1)}
            </Text>
          </View>
        </View>
        <Text numberOfLines={1} className="text-muted text-[12.5px]">
          {salon.area} ·{' '}
          <Text className="text-ink font-semibold">From ৳{minPrice}</Text>
        </Text>
      </View>
    </AnimatedPressable>
  );
}
