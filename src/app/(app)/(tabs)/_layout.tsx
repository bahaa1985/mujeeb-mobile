import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { Tabs } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { notificationsApi } from '@/api';
import type { TranslationKey } from '@/i18n';
import { useAuth } from '@/providers/auth-provider';
import { useSettings } from '@/providers/settings-provider';
import { useColors } from '@/ui';

const tabs = [
  {
    name: 'index',
    label: 'dashboard',
    iosIcon: 'square.grid.2x2.fill',
    androidIcon: 'dashboard',
  },
  {
    name: 'messages',
    label: 'messages',
    iosIcon: 'message.fill',
    androidIcon: 'chat',
  },
  {
    name: 'inventory',
    label: 'inventory',
    iosIcon: 'shippingbox.fill',
    androidIcon: 'inventory_2',
  },
  {
    name: 'notifications',
    label: 'notifications',
    iosIcon: 'bell.fill',
    androidIcon: 'notifications',
  },
  {
    name: 'profile',
    label: 'profile',
    iosIcon: 'person.crop.circle.fill',
    androidIcon: 'person',
  },
] satisfies readonly {
  name: 'index' | 'messages' | 'inventory' | 'notifications' | 'profile';
  label: TranslationKey;
  iosIcon: SFSymbol;
  androidIcon: AndroidSymbol;
}[];

export default function TabLayout() {
  const { user } = useAuth();
  const { t, direction } = useSettings();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);
  const unreadNotifications = useQuery({
    queryKey: ['notifications', 'badge', user?.id, user?.pharmacy_id],
    enabled: Boolean(user?.id),
    queryFn: () => notificationsApi.list(1, user!.pharmacy_id, 1),
  });
  const unreadCount = unreadNotifications.data?.unreadCount ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 68 + bottomInset - 8,
          paddingTop: 7,
          paddingBottom: bottomInset,
          direction,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          writingDirection: direction,
          textAlign: 'center',
        },
        tabBarIconStyle: { marginBottom: 1 },
      }}
    >
      {tabs.map(({ name, label, iosIcon, androidIcon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: t(label),
            tabBarLabel: t(label),
            ...(name === 'notifications' && unreadCount > 0
              ? {
                  tabBarBadge: unreadCount > 99 ? '99+' : unreadCount,
                  tabBarBadgeStyle: {
                    backgroundColor: colors.danger,
                    color: colors.surface,
                    fontSize: 10,
                    fontWeight: '700',
                    minWidth: 18,
                  },
                }
              : {}),
            tabBarIcon: ({ color, focused }) => (
              <View className="items-center justify-center">
                <SymbolView
                  name={{
                    ios: iosIcon,
                    android: androidIcon,
                    web: androidIcon,
                  }}
                  size={22}
                  tintColor={color}
                  weight={focused ? 'semibold' : 'regular'}
                />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
