import { type ReactNode, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { router, usePathname } from 'expo-router';
import Animated, { Easing, FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bell,
  Clock,
  Heart,
  LocateFixed,
  LogOut,
  Menu,
  Moon,
  Store,
  Sun,
  User,
} from 'lucide-react-native';
import { ConfirmModal, Logo } from '@/components/ui/Primitives';
import {
  formatNotificationMessage,
  getInitials,
  resolveNotificationTarget,
  useAreaLocator,
} from '@/lib/format';
import { usePalette } from '@/lib/theme';
import { sessionRecipient, useAppStore, useSession } from '@/store/appStore';

export function Header({
  showSavedOnly = false,
  onToggleSavedOnly,
  onLogoPress,
  onSelectManagerTab,
}: {
  showSavedOnly?: boolean;
  onToggleSavedOnly?: () => void;
  onLogoPress?: () => void;
  onSelectManagerTab?: (tab: 'requests' | 'queue') => void;
}) {
  const { session, customer, salon, unreadNotifications } = useSession();
  const theme = useAppStore((s) => s.theme);
  const detectedArea = useAppStore((s) => s.detectedArea);
  const notifications = useAppStore((s) => s.notifications);
  const appointments = useAppStore((s) => s.appointments);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const logout = useAppStore((s) => s.logout);
  const markRead = useAppStore((s) => s.markRead);
  const markAllRead = useAppStore((s) => s.markAllRead);
  const clearNotifications = useAppStore((s) => s.clearNotifications);
  const setManagerTabTarget = useAppStore((s) => s.setManagerTabTarget);

  const pathname = usePathname();
  const p = usePalette(theme);
  const insets = useSafeAreaInsets();
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const { locating, locate } = useAreaLocator();

  const recipient = sessionRecipient(session);
  const userNotifs = recipient
    ? notifications.filter(
        (n) =>
          n.recipient_role === recipient.role &&
          n.recipient_id === recipient.id,
      )
    : [];

  const displayName =
    session.role === 'customer'
      ? customer?.full_name
      : session.role === 'manager'
        ? salon?.salon_name || 'Manager'
        : null;
  const initials = getInitials(displayName);
  const onInk = p.isDark ? '#18191d' : '#ffffff';

  const openNotification = (n: (typeof userNotifs)[number]) => {
    if (session.role === 'guest') return;
    setNotifOpen(false);
    const target = resolveNotificationTarget(session.role, n, appointments);
    if (target.kind === 'bookings') {
      router.navigate({
        pathname: '/(tabs)/bookings',
        params: { tab: target.tab },
      });
    } else if (onSelectManagerTab) {
      onSelectManagerTab(target.tab);
    } else {
      setManagerTabTarget(target.tab);
      if (pathname !== '/manager') router.navigate('/(tabs)/manager');
    }
    if (!n.read) requestAnimationFrame(() => markRead(n.id));
  };

  const go = (path: Parameters<typeof router.push>[0]) => {
    setMenuOpen(false);
    router.push(path);
  };

  return (
    <View className="bg-card h-14.5 flex-row items-center justify-between px-4">
      <Pressable
        onPress={onLogoPress}
        hitSlop={6}
        className="active:opacity-75"
      >
        <Logo width={138} height={34} />
      </Pressable>

      <View className="flex-row items-center gap-2">
        {session.role !== 'guest' ? (
          <Pressable
            onPress={() => {
              setMenuOpen(false);
              setNotifOpen(true);
            }}
            accessibilityLabel="Notifications"
            className="bg-subtle h-9.5 w-9.5 items-center justify-center rounded-full active:scale-95"
          >
            <Bell size={17} color={p.ink} />
            {unreadNotifications.length > 0 ? (
              <View className="border-card bg-brand absolute -top-0.5 -right-0.5 h-4.25 min-w-4.25 items-center justify-center rounded-full border-[1.5px] px-1">
                <Text className="text-[9px] font-extrabold text-white">
                  {unreadNotifications.length > 9
                    ? '9+'
                    : unreadNotifications.length}
                </Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => {
            setNotifOpen(false);
            setMenuOpen(true);
          }}
          accessibilityLabel="Account menu"
          className="border-line bg-card h-9.5 flex-row items-center gap-2 rounded-full border pr-1 pl-2.5 active:scale-95"
        >
          <Menu size={16} color={p.ink} />
          <View className="bg-ink h-7 w-7 items-center justify-center rounded-full">
            {initials ? (
              <Text className="text-on-ink text-[10px] font-extrabold">
                {initials}
              </Text>
            ) : (
              <User size={14} color={onInk} />
            )}
          </View>
        </Pressable>
      </View>

      <Popover
        visible={notifOpen}
        onClose={() => setNotifOpen(false)}
        className="mx-3.5 max-h-100"
        style={{ marginTop: insets.top + 60 }}
      >
        <View className="border-border flex-row items-center justify-between border-b px-4 py-3">
          <Text className="text-ink text-[15px] font-extrabold">
            Notifications
          </Text>
          {unreadNotifications.length > 0 ? (
            <Pressable onPress={markAllRead} hitSlop={8}>
              <Text className="text-ink text-xs font-semibold">Mark read</Text>
            </Pressable>
          ) : null}
        </View>
        <ScrollView>
          {userNotifs.length === 0 ? (
            <Text className="text-muted py-7 text-center text-xs">
              No notifications yet.
            </Text>
          ) : (
            userNotifs.slice(0, 12).map((n, idx) => (
              <Pressable
                key={n.id}
                onPress={() => openNotification(n)}
                className={`active:bg-subtle gap-0.75 px-4 py-3 ${
                  !n.read ? 'bg-brand-soft' : ''
                } ${idx > 0 ? 'border-border border-t' : ''}`}
              >
                <Text className="text-ink text-[13px] font-bold">
                  {n.title}
                </Text>
                <Text className="text-muted text-xs leading-[17px]">
                  {formatNotificationMessage(n.message)}
                </Text>
              </Pressable>
            ))
          )}
        </ScrollView>
        {userNotifs.length > 0 ? (
          <Pressable
            onPress={clearNotifications}
            className="border-border active:bg-subtle items-center border-t py-2.75"
          >
            <Text className="text-brand text-[12.5px] font-bold">
              Clear notifications
            </Text>
          </Pressable>
        ) : null}
      </Popover>

      <Popover
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        className="mr-3.5 ml-auto w-61"
        style={{ marginTop: insets.top + 60 }}
      >
        {displayName ? (
          <View className="border-border border-b px-4 py-3">
            <Text numberOfLines={1} className="text-ink text-sm font-extrabold">
              {displayName}
            </Text>
            <Text className="text-muted mt-px text-[11px]">
              {session.role === 'manager'
                ? 'Salon Manager'
                : 'Customer Account'}
            </Text>
          </View>
        ) : null}

        <View className="py-1.5">
          {session.role === 'guest' ? (
            <>
              <MenuItem
                icon={<User size={16} color={p.ink} />}
                label="Sign in / Sign up"
                bold
                onPress={() =>
                  go({ pathname: '/auth', params: { role: 'customer' } })
                }
              />
              <MenuItem
                icon={<Store size={16} color={p.brand} />}
                label="Salon Manager Portal"
                onPress={() =>
                  go({ pathname: '/auth', params: { role: 'manager' } })
                }
              />
            </>
          ) : session.role === 'customer' ? (
            <>
              <MenuItem
                icon={<Clock size={16} color={p.brand} />}
                label="My Bookings"
                bold
                onPress={() => go('/(tabs)/bookings')}
              />
              {onToggleSavedOnly ? (
                <MenuItem
                  icon={
                    <Heart
                      size={16}
                      color={showSavedOnly ? p.brand : p.ink}
                      fill={showSavedOnly ? p.brand : 'transparent'}
                    />
                  }
                  label={
                    showSavedOnly ? 'Showing saved salons' : 'Saved salons'
                  }
                  onPress={() => {
                    setMenuOpen(false);
                    onToggleSavedOnly();
                  }}
                />
              ) : null}
            </>
          ) : (
            <MenuItem
              icon={<Store size={16} color={p.brand} />}
              label="Manager Dashboard"
              bold
              onPress={() => go('/(tabs)/manager')}
            />
          )}

          <View className="bg-border my-1 h-px" />
          <MenuItem
            icon={<LocateFixed size={16} color={p.ink} />}
            label={
              locating
                ? 'Detecting area…'
                : detectedArea
                  ? `Area: ${detectedArea}`
                  : 'Detect my area'
            }
            onPress={() => void locate()}
          />
          <MenuItem
            icon={
              p.isDark ? (
                <Sun size={16} color={p.ink} />
              ) : (
                <Moon size={16} color={p.ink} />
              )
            }
            label={p.isDark ? 'Light mode' : 'Dark mode'}
            onPress={toggleTheme}
          />

          {session.role !== 'guest' ? (
            <>
              <View className="bg-border my-1 h-px" />
              <MenuItem
                icon={<LogOut size={16} color={p.brand} />}
                label="Log out"
                danger
                bold
                onPress={() => {
                  setMenuOpen(false);
                  setLogoutOpen(true);
                }}
              />
            </>
          ) : null}
        </View>
      </Popover>

      <ConfirmModal
        visible={logoutOpen}
        title="Log out?"
        message="You can sign back in anytime to view your bookings and saved salons."
        confirmLabel="Log out"
        cancelLabel="Stay"
        onCancel={() => setLogoutOpen(false)}
        onConfirm={() => {
          setLogoutOpen(false);
          logout();
          router.replace('/(tabs)');
        }}
      />
    </View>
  );
}

const Popover = ({
  visible,
  onClose,
  className = '',
  style,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  className?: string;
  style?: ViewStyle;
  children: ReactNode;
}) => (
  <Modal
    visible={visible}
    transparent
    statusBarTranslucent
    navigationBarTranslucent
    animationType="none"
    onRequestClose={onClose}
  >
    <Pressable className="absolute inset-0" onPress={onClose}>
      <Animated.View
        entering={FadeIn.duration(140)}
        className="absolute inset-0 bg-black/30"
      />
    </Pressable>
    <Animated.View
      entering={FadeInDown.duration(160).easing(Easing.out(Easing.cubic))}
      className={`border-border bg-card elevation-lg overflow-hidden rounded-2xl border ${className}`}
      style={style}
    >
      {children}
    </Animated.View>
  </Modal>
);

const MenuItem = ({
  icon,
  label,
  onPress,
  bold = false,
  danger = false,
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  bold?: boolean;
  danger?: boolean;
}) => (
  <Pressable
    onPress={onPress}
    className="active:bg-subtle flex-row items-center gap-2.75 px-4 py-2.75"
  >
    {icon}
    <Text
      numberOfLines={1}
      className={`text-[13px] ${danger ? 'text-brand' : 'text-ink'} ${bold ? 'font-bold' : 'font-semibold'}`}
    >
      {label}
    </Text>
  </Pressable>
);
