import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { restoreIdentity } from '@/lib/api/auth';
import { fetchCustomerBookings } from '@/lib/api/bookings';
import { fetchPublicCatalog } from '@/lib/api/catalog';
import { fetchManagerData } from '@/lib/api/manager';
import { registerDevicePushToken } from '@/lib/api/push';
import { resolveNotificationTarget } from '@/lib/format';
import { useAppStore } from '@/store/appStore';
import './globals.css';

SplashScreen.preventAutoHideAsync();

function handlePushResponse(
  response: Notifications.NotificationResponse | null,
) {
  const data = response?.notification.request.content.data as
    | { title?: string; message?: string; appointment_id?: string | null }
    | undefined;
  const store = useAppStore.getState();
  if (!data || store.session.role === 'guest') return;

  const target = resolveNotificationTarget(
    store.session.role,
    data,
    store.appointments,
  );
  if (target.kind === 'bookings') {
    router.navigate({
      pathname: '/(tabs)/bookings',
      params: { tab: target.tab },
    });
  } else {
    store.setManagerTabTarget(target.tab);
    router.navigate('/(tabs)/manager');
  }
}

export default function RootLayout() {
  const theme = useAppStore((s) => s.theme);
  const [loaded, error] = useFonts({
    PlusJakartaSans: require('../assets/fonts/PlusJakartaSans.ttf'),
  });

  useEffect(() => {
    const store = useAppStore.getState();
    void store.loadTheme();

    void fetchPublicCatalog()
      .then((catalog) => useAppStore.getState().setCatalog(catalog))
      .catch(() => undefined);

    void restoreIdentity()
      .then((identity) => {
        if (!identity) return;
        const s = useAppStore.getState();
        if (identity.role === 'customer') {
          s.setCustomer(identity.profile);
          void registerDevicePushToken();
          return fetchCustomerBookings(identity.profile.customer_id).then((b) =>
            useAppStore.getState().setCustomerBookings(b),
          );
        }
        return fetchManagerData(identity.profile.salon_id).then((data) => {
          const cur = useAppStore.getState();
          cur.setManager(identity.profile);
          cur.setManagerData(data);
          void registerDevicePushToken();
          router.replace(
            identity.profile.salon_id ? '/(tabs)/manager' : '/(tabs)/setup',
          );
        });
      })
      .then(() => Notifications.getLastNotificationResponseAsync())
      .then((res) => {
        if (res) handlePushResponse(res);
      })
      .catch(() => undefined);

    const sub =
      Notifications.addNotificationResponseReceivedListener(handlePushResponse);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="salon/[id]"
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen
            name="auth"
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
