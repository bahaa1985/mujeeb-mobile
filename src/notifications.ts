import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';

export type NotificationPermissionResult =
  | { status: 'granted' }
  | { status: 'denied'; canAskAgain: true }
  | { status: 'settings-required'; canAskAgain: false };

export async function requestNotificationPermission(): Promise<NotificationPermissionResult> {
  if (Platform.OS === 'web') {
    return { status: 'settings-required', canAskAgain: false };
  }

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return { status: 'granted' };

  if (current.status === 'denied' && !current.canAskAgain) {
    return { status: 'settings-required', canAskAgain: false };
  }

  const requested = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: true,
      allowSound: true,
    },
  });

  if (requested.granted) return { status: 'granted' };

  return requested.canAskAgain
    ? { status: 'denied', canAskAgain: true }
    : { status: 'settings-required', canAskAgain: false };
}

export async function openNotificationSettings(): Promise<void> {
  await Linking.openSettings();
}