import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { usersApi } from '@/api';
import { requestNotificationPermission } from '@/notifications';

export async function registerPushToken(): Promise<
  | { status: 'registered'; token: string }
  | { status: 'permission-denied' }
  | { status: 'settings-required' }
  | { status: 'unsupported' }
> {
  if (Platform.OS === 'web' || !Device.isDevice) {
    return { status: 'unsupported' };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('notifications_v3', {
      name: 'Notifications',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: 'notification_sound',
    });
  }

  const permission = await requestNotificationPermission();
  if (permission.status !== 'granted') {
    return permission.status === 'settings-required'
      ? { status: 'settings-required' }
      : { status: 'permission-denied' };
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;

  if (!projectId) {
    throw new Error('Expo project ID is missing from app configuration.');
  }

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await usersApi.savePushToken(token);

  return { status: 'registered', token };
}