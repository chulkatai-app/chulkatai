import { Tabs } from 'expo-router';
import { Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CalendarCheck,
  Compass,
  Settings,
  Store,
  User,
} from 'lucide-react-native';
import { usePalette } from '@/lib/theme';
import { useAppStore, useSession } from '@/store/appStore';

const TABS = {
  index: { label: 'Explore', Icon: Compass },
  bookings: { label: 'Bookings', Icon: CalendarCheck },
  manager: { label: 'Dashboard', Icon: Store },
  setup: { label: 'Setup', Icon: Settings },
  account: { label: 'Account', Icon: User },
} as const;

const CUSTOMER_TABS = ['index', 'bookings', 'account'] as const;
const MANAGER_TABS = ['manager', 'setup', 'account'] as const;

type TabBarProps = {
  state: { routes: Array<{ key: string; name: string }>; index: number };
  emitter: {
    emit: (options: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
  insets: { bottom: number };
};

function CustomTabBar({ state, emitter, navigateToTab, insets }: TabBarProps) {
  const { session, unreadNotifications } = useSession();
  const p = usePalette(useAppStore((s) => s.theme));
  const safeInsets = useSafeAreaInsets();
  const visible = session.role === 'manager' ? MANAGER_TABS : CUSTOMER_TABS;
  const active = state.routes[state.index]?.name;
  const bottomPad =
    insets.bottom || safeInsets.bottom || (Platform.OS === 'ios' ? 10 : 8);

  return (
    <View
      className="border-line bg-card flex-row border-t-[0.5px] pt-2.25"
      style={{ paddingBottom: bottomPad }}
    >
      {visible.map((name) => {
        const route = state.routes.find((r) => r.name === name);
        if (!route) return null;
        const focused = active === name;
        const { Icon, label } = TABS[name];

        return (
          <Pressable
            key={route.key}
            hitSlop={4}
            onPress={() => {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            className="flex-1 items-center justify-center gap-0.75 active:opacity-60"
          >
            <View className="relative px-1">
              <Icon
                size={22}
                color={focused ? p.brand : p.muted}
                strokeWidth={focused ? 2.25 : 1.7}
              />
              {name === 'account' && unreadNotifications.length > 0 ? (
                <View className="border-card bg-brand absolute -top-px right-px h-2 w-2 rounded-full border-[1.5px]" />
              ) : null}
            </View>
            <Text
              className={`text-[10px] tracking-[0.1px] ${
                focused ? 'text-brand font-bold' : 'text-muted font-medium'
              }`}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabLayout() {
  const theme = useAppStore((s) => s.theme);
  const role = useAppStore((s) => s.session.role);
  const sessionVersion = useAppStore((s) => s.sessionVersion);
  const p = usePalette(theme);
  const isManager = role === 'manager';

  return (
    <Tabs
      key={sessionVersion}
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: 'none',
        sceneStyle: { backgroundColor: p.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ href: isManager ? null : undefined }}
      />
      <Tabs.Screen
        name="bookings"
        options={{ href: isManager ? null : undefined }}
      />
      <Tabs.Screen
        name="manager"
        options={{ href: isManager ? undefined : null }}
      />
      <Tabs.Screen
        name="setup"
        options={{ href: isManager ? undefined : null }}
      />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
