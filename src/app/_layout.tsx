import 'react-native-url-polyfill/auto';
import '@/global.css';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/providers/auth-provider';
import { SettingsProvider } from '@/providers/settings-provider';
import { colorsForScheme } from '@/theme';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
      refetchOnWindowFocus: true,
    },
  },
});

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handledResponses = new Set<string>();
    const handleNotificationResponse = (response: Notifications.NotificationResponse) => {
      const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (handledResponses.has(responseKey)) return;
      handledResponses.add(responseKey);

      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      const data = response.notification.request.content.data ?? {};
      const contact = data.contactNumber
        ?? data.fromNumber
        ?? data.from_number
        ?? data.contact_number;
      if (typeof contact === 'string' && contact.trim()) {
        router.push({
          pathname: '/(app)/(tabs)/messages',
          params: { contactNumber: contact },
        });
      } else {
        router.push('/(app)/(tabs)/notifications');
      }

      Notifications.clearLastNotificationResponse();
    };

    if (Platform.OS === 'android') {
      void Notifications.setNotificationChannelAsync('notifications_v3', {
        name: 'Notifications',
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: 'notification_sound',
      }).catch((error: unknown) => {
        console.error('Failed to configure the Android notification channel:', error);
      });
    }

    const receivedSubscription = Notifications.addNotificationReceivedListener(() => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) handleNotificationResponse(response);
      })
      .catch((error: unknown) => {
        console.error('Failed to read the notification that opened the app:', error);
      });

    return () => {
      receivedSubscription.remove();
      responseSubscription.remove();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <SettingsProvider>
          <AuthProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colorsForScheme.light.background },
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="(auth)" />
              <Stack.Screen name="(app)" />
            </Stack>
          </AuthProvider>
        </SettingsProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
