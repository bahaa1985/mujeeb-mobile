import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { dashboardApi, subscriptionApi } from '@/api';
import type { Message } from '@/types';
import { useAuth } from '@/providers/auth-provider';
import { useSettings } from '@/providers/settings-provider';
import { ActionButton, AppText, Card, LoadingInline, PageHeader, Screen, useColors } from '@/ui';

type Period = 'week' | 'month' | 'year';

interface DashboardMetric {
  label: string;
  value: string | number;
  caption?: string;
}

const periodStart = (period: Period, now: Date) => {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  } else if (period === 'month') {
    start.setDate(1);
  } else {
    start.setMonth(0, 1);
  }
  return start;
};

export default function DashboardScreen() {
  const { user } = useAuth();
  const { t, language } = useSettings();
  const colors = useColors();
  const [period, setPeriod] = useState<Period>('month');
  const stats = useQuery({
    queryKey: ['dashboard', user?.pharmacy_id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [messages, mostRequestedItem, inventory, inventoryMetrics] = await Promise.all([
        dashboardApi.messages(),
        dashboardApi.mostRequestedItem(),
        dashboardApi.inventoryCount(),
        dashboardApi.inventoryDashboardMetrics(user!.pharmacy_id),
      ]);
      return { messages, mostRequestedItem, inventory, inventoryMetrics };
    },
  });
  const subscription = useQuery({
    queryKey: ['subscription', user?.pharmacy_id],
    enabled: Boolean(user?.pharmacy_id),
    queryFn: () => subscriptionApi.current(user!.pharmacy_id),
  });

  const metrics = useMemo(() => {
    if (!stats.data) return null;
    const now = new Date();
    const start = periodStart(period, now);
    const messages = stats.data.messages.filter((message: Message) => {
      const createdAt = new Date(message.created_at);
      return !Number.isNaN(createdAt.getTime()) && createdAt >= start && createdAt <= now;
    });
    const incomingMessages = messages.filter((message: Message) => [1, 2, 3, 4, 13].includes(Number(message.message_type)));
    const customers = new Map<string, number>();
    for (const message of incomingMessages) {
      const customer = message.from_number.trim();
      if (customer) customers.set(customer, (customers.get(customer) ?? 0) + 1);
    }

    const topCustomer = [...customers.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const processed = messages.filter((message: Message) => [3, 4].includes(Number(message.message_type))).length;
    const percentage = messages.length ? Math.round((processed / messages.length) * 100) : 0;
    const lastUpload = stats.data.inventoryMetrics.lastInventoryUpload
      ? new Date(stats.data.inventoryMetrics.lastInventoryUpload)
      : null;

    return {
      messages: messages.length,
      orders: messages.filter((message: Message) => Number(message.message_type) === 11).length,
      topCustomer: topCustomer ?? t('noData'),
      topMedicine: stats.data.mostRequestedItem?.name ?? t('noData'),
      processed,
      percentage,
      failed: messages.filter((message: Message) => Number(message.message_type) === 13).length,
      lastUpload: lastUpload
        && !Number.isNaN(lastUpload.getTime())
        ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(lastUpload)
        : t('noData'),
    };
  }, [language, period, stats.data, t]);

  const messagingMetrics: DashboardMetric[] = metrics ? [
    { label: t('totalMessages'), value: metrics.messages },
    { label: t('topMedicine'), value: metrics.topMedicine },
    { label: t('topCustomer'), value: metrics.topCustomer },
    { label: t('aiProcessed'), value: metrics.processed, caption: `${metrics.percentage}% ${t('ofMessages')}` },
    { label: t('aiFailed'), value: metrics.failed },
  ] : [];
  const inventoryMetrics: DashboardMetric[] = metrics ? [
    { label: t('inventoryItems'), value: stats.data?.inventory ?? 0 },
    { label: t('orders'), value: metrics.orders },
    { label: t('dashboardOutOfStock'), value: stats.data?.inventoryMetrics.outOfStockCount ?? 0 },
    { label: t('lastInventoryUpload'), value: metrics.lastUpload },
  ] : [];

  const periodOptions: { value: Period; label: string }[] = [
    { value: 'week', label: t('byWeek') },
    { value: 'month', label: t('byMonth') },
    { value: 'year', label: t('byYear') },
  ];

  return (
    <Screen>
      <PageHeader title={t('dashboard')} subtitle={t('welcome')} />
      {subscription.data?.subscription_state === 'SUSPENDED' ? (
        <Card style={{ borderColor: colors.warning, backgroundColor: colors.primarySoft }}>
          <AppText style={{ fontWeight: '700', color: colors.warning }}>{t('renewNotice')}</AppText>
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', alignSelf: 'flex-end', borderRadius: 10, padding: 4, backgroundColor: colors.surface }}>
        {periodOptions.map((option) => (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: period === option.value }}
            onPress={() => setPeriod(option.value)}
            style={{
              borderRadius: 8,
              paddingHorizontal: 12,
              paddingVertical: 9,
              backgroundColor: period === option.value ? colors.primary : 'transparent',
            }}
          >
            <Text style={{ color: period === option.value ? '#ffffff' : colors.muted, fontWeight: '700', fontSize: 13 }}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {stats.isLoading ? <LoadingInline /> : stats.isError ? (
        <Card>
          <AppText>{t('requestFailed')}</AppText>
          <ActionButton title={t('retry')} variant="secondary" onPress={() => void stats.refetch()} />
        </Card>
      ) : (
        <>
          <View style={{ gap: 12 }}>
            <AppText style={{ fontWeight: '800', fontSize: 19 }}>{t('messagingGroup')}</AppText>
            {messagingMetrics.map(({ label, value, caption }) => (
              <Card key={label} style={{ gap: 5 }}>
                <AppText muted>{label}</AppText>
                <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{value}</Text>
                {caption ? <AppText muted style={{ fontSize: 12 }}>{caption}</AppText> : null}
              </Card>
            ))}
          </View>
          <View style={{ gap: 12 }}>
            <AppText style={{ fontWeight: '800', fontSize: 19 }}>{t('inventoryGroup')}</AppText>
            {inventoryMetrics.map(({ label, value }) => (
              <Card key={label} style={{ gap: 5 }}>
                <AppText muted>{label}</AppText>
                <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{value}</Text>
              </Card>
            ))}
          </View>
        </>
      )}
      <Card>
        <AppText style={{ fontWeight: '700', fontSize: 17 }}>{user?.username}</AppText>
        <AppText muted>{user?.mobile}</AppText>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={() => router.push('/(app)/(tabs)/messages')}
            style={{ flex: 1, borderRadius: 9, backgroundColor: colors.primarySoft, padding: 13 }}
          >
            <Text style={{ color: colors.primary, fontWeight: '700', textAlign: 'center' }}>{t('messages')}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/(app)/(tabs)/inventory')}
            style={{ flex: 1, borderRadius: 9, backgroundColor: colors.primarySoft, padding: 13 }}
          >
            <Text style={{ color: colors.primary, fontWeight: '700', textAlign: 'center' }}>{t('inventory')}</Text>
          </Pressable>
        </View>
      </Card>
    </Screen>
  );
}
