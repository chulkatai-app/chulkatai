import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { rpc } from './client';

const TOKEN_KEY = 'chulkatai:push_token';
let cachedToken: string | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function registerDevicePushToken(): Promise<string | null> {
  if (!Device.isDevice) return null;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Bookings & Queue Updates',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: '#ea3323',
    });
  }
  const { status } =
    (await Notifications.getPermissionsAsync()).status === 'granted'
      ? { status: 'granted' as const }
      : await Notifications.requestPermissionsAsync();
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (status !== 'granted' || !projectId) return null;

  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId }))
      .data;
    cachedToken = token;
    await AsyncStorage.setItem(TOKEN_KEY, token);
    await rpc<void>('register_push_token', { p_token: token });
    return token;
  } catch {
    return null;
  }
}

export async function unregisterDevicePushToken(): Promise<void> {
  const token =
    cachedToken ?? (await AsyncStorage.getItem(TOKEN_KEY).catch(() => null));
  cachedToken = null;
  await AsyncStorage.removeItem(TOKEN_KEY).catch(() => undefined);
  if (token)
    await rpc<void>('remove_push_token', { p_token: token }).catch(
      () => undefined,
    );
}
