import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Modal, Text, View } from 'react-native';
import { z } from 'zod';

import { errorMessage, usersApi } from '@/api';
import { useAuth } from '@/providers/auth-provider';
import { useSettings } from '@/providers/settings-provider';
import { WhatsAppInstanceModal } from '@/components/WhatsAppInstanceModal';
import type { User } from '@/types';
import { ActionButton, AppText, Card, EmptyState, ErrorBanner, Field, LoadingInline, PageHeader, Screen, useColors } from '@/ui';

const createUserSchema = z.object({
  username: z.string().trim().min(3).max(30),
  mobile: z.string().trim().min(10).max(13),
  password: z.string().min(8).max(20),
});
type CreateUserForm = z.infer<typeof createUserSchema>;

const editUserSchema = z.object({
  username: z.string().trim().min(3).max(30),
  mobile: z.string().trim().min(10).max(13),
  password: z.string().max(20).refine((password) => !password || password.length >= 8),
});
type EditUserForm = z.infer<typeof editUserSchema>;

export default function UsersScreen() {
  const { user, updateUser } = useAuth();
  const { t } = useSettings();
  const colors = useColors();
  const queryClient = useQueryClient();
  const activeUsersCount = user?.activeUsersCount ?? 0;
  const maxUsers = user?.maxUsers ?? 0;
  const isUserLimitReached = user?.role_id === 2 && activeUsersCount >= maxUsers;
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [requestError, setRequestError] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const users = useQuery({
    queryKey: ['pharmacy-users', user?.pharmacy_id],
    enabled: user?.role_id === 2,
    queryFn: () => usersApi.list(user!.pharmacy_id),
    refetchInterval: (query) => {
      const selected = query.state.data?.find((item) => item.id === selectedUserId);
      return selectedUserId !== null && selected?.instance_status !== 'open' ? 3000 : false;
    },
  });
  const selectedUser = users.data?.find((item) => item.id === selectedUserId) ?? null;
  const { control, handleSubmit, reset, formState: { errors } } = useForm<CreateUserForm>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { username: '', mobile: '', password: '' },
  });
  const { control: editControl, handleSubmit: handleEditSubmit, reset: resetEdit, formState: editFormState } = useForm<EditUserForm>({
    resolver: zodResolver(editUserSchema),
    defaultValues: { username: '', mobile: '', password: '' },
  });

  useEffect(() => {
    resetEdit({
      username: editingUser?.username ?? '',
      mobile: editingUser?.mobile ?? '',
      password: '',
    });
  }, [editingUser, resetEdit]);

  const invalidateUsers = () =>
    queryClient.invalidateQueries({ queryKey: ['pharmacy-users', user?.pharmacy_id] });
  const closeConnection = () => setSelectedUserId(null);
  const create = useMutation({
    mutationFn: (values: CreateUserForm) => usersApi.create({ ...values, pharmacy_id: user!.pharmacy_id, role_id: 3 }),
    onSuccess: async (createdUser) => {
      if (
        user?.role_id === 2 &&
        typeof createdUser.activeUsersCount === 'number' &&
        typeof createdUser.maxUsers === 'number'
      ) {
        updateUser({
          ...user,
          activeUsersCount: createdUser.activeUsersCount,
          maxUsers: createdUser.maxUsers,
        });
      }
      reset();
      setRequestError('');
      await invalidateUsers();
    },
    onError: (reason) => setRequestError(errorMessage(reason, t('requestFailed'))),
  });
  const update = useMutation({
    mutationFn: ({ id, values }: { id: number; values: EditUserForm }) => usersApi.update(id, {
      username: values.username,
      mobile: values.mobile,
      ...(values.password ? { password: values.password } : {}),
    }),
    onSuccess: async (updatedUser) => {
      if (
        user?.role_id === 2 &&
        typeof updatedUser.activeUsersCount === 'number' &&
        typeof updatedUser.maxUsers === 'number'
      ) {
        updateUser({
          ...user,
          activeUsersCount: updatedUser.activeUsersCount,
          maxUsers: updatedUser.maxUsers,
        });
      }
      setEditingUser(null);
      setRequestError('');
      await invalidateUsers();
    },
    onError: (reason) => setRequestError(errorMessage(reason, t('requestFailed'))),
  });
  const setUserActive = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => usersApi.update(id, { is_active: active }),
    onSuccess: async (updatedUser) => {
      if (
        user?.role_id === 2 &&
        typeof updatedUser.activeUsersCount === 'number' &&
        typeof updatedUser.maxUsers === 'number'
      ) {
        updateUser({
          ...user,
          activeUsersCount: updatedUser.activeUsersCount,
          maxUsers: updatedUser.maxUsers,
        });
      }
      setRequestError('');
      await invalidateUsers();
    },
    onError: (reason) => setRequestError(errorMessage(reason, t('requestFailed'))),
  });

  const handleCreateUser = (values: CreateUserForm) => {
    if (user?.role_id === 2 && isUserLimitReached) {
      setRequestError(t(maxUsers > 0 ? 'userLimitReached' : 'noActiveSubscription'));
      return;
    }
    setRequestError('');
    create.mutate(values);
  };

  const handleUserActivation = (id: number, active: boolean) => {
    if (active && user?.role_id === 2 && isUserLimitReached) {
      setRequestError(t(maxUsers > 0 ? 'userLimitReached' : 'noActiveSubscription'));
      return;
    }
    setRequestError('');
    setUserActive.mutate({ id, active });
  };

  if (user?.role_id !== 2) return <Redirect href="/(app)/(tabs)/profile" />;

  return (
    <Screen>
      <PageHeader title={t('usersManagement')} />
      <ErrorBanner message={requestError} />
      <Card>
        <AppText style={{ fontWeight: '700', fontSize: 17 }}>{t('createStaff')}</AppText>
        <View style={{
          alignSelf: 'flex-start',
          borderRadius: 16,
          paddingHorizontal: 10,
          paddingVertical: 5,
          backgroundColor: isUserLimitReached ? colors.danger + '18' : colors.primarySoft,
        }}>
          <Text style={{
            color: isUserLimitReached ? colors.danger : colors.primary,
            fontSize: 12,
            fontWeight: '700',
          }}>
            {t('activeUsersCount')}: {activeUsersCount}/{maxUsers}
          </Text>
        </View>
        {isUserLimitReached ? (
          <AppText style={{ color: colors.danger, fontSize: 13 }}>
            {t(maxUsers > 0 ? 'userLimitReached' : 'noActiveSubscription')}
          </AppText>
        ) : null}
        <Controller control={control} name="username" render={({ field }) => <Field label={t('username')} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.username?.message} />} />
        <Controller control={control} name="mobile" render={({ field }) => <Field label={t('mobile')} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} keyboardType="phone-pad" error={errors.mobile?.message} />} />
        <Controller control={control} name="password" render={({ field }) => <Field label={t('password')} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} secureTextEntry error={errors.password?.message} />} />
        <ActionButton title={t('create')} onPress={handleSubmit(handleCreateUser)} loading={create.isPending} disabled={isUserLimitReached} />
      </Card>
      <View style={{ gap: 12 }}>
        <AppText style={{ fontWeight: '700', fontSize: 18 }}>{t('staffMembers')}</AppText>
        {users.isLoading ? <LoadingInline /> : users.isError ? (
          <Card><ErrorBanner message={errorMessage(users.error, t('requestFailed'))} /><ActionButton title={t('retry')} onPress={() => void users.refetch()} /></Card>
        ) : users.data?.length ? users.data.map((pharmacyUser) => (
          <Card key={pharmacyUser.id} style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: colors.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <Text style={{ color: colors.primary, fontSize: 18, fontWeight: '800' }}>
                  {pharmacyUser.username.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText style={{ fontWeight: '700', fontSize: 16 }}>{pharmacyUser.username}</AppText>
                <AppText muted>{pharmacyUser.mobile} · {pharmacyUser.role_id === 2 ? t('admin') : t('staff')}</AppText>
              </View>
              <View style={{
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: 20,
                backgroundColor: pharmacyUser.is_active ? colors.success + '18' : colors.danger + '18',
              }}>
                <Text style={{ color: pharmacyUser.is_active ? colors.success : colors.danger, fontSize: 11, fontWeight: '700' }}>
                  {pharmacyUser.is_active ? t('active') : t('inactive')}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppText muted>{t('whatsappInstance')}</AppText>
              <Text style={{
                color: pharmacyUser.instance_status === 'open' ? colors.success : colors.muted,
                fontSize: 12,
                fontWeight: '700',
              }}>
                {pharmacyUser.instance_status === 'open' ? t('whatsappConnected') : t('whatsappDisconnected')}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <ActionButton
                  title={t('edit')}
                  variant="secondary"
                  onPress={() => {
                    setRequestError('');
                    setEditingUser(pharmacyUser);
                  }}
                />
              </View>
              {pharmacyUser.id !== user.id ? (
                <View style={{ flex: 1 }}>
                  <ActionButton
                    title={pharmacyUser.is_active ? t('deactivate') : t('activate')}
                    variant={pharmacyUser.is_active ? 'danger' : 'primary'}
                    loading={setUserActive.isPending}
                    disabled={!pharmacyUser.is_active && isUserLimitReached}
                    onPress={() => handleUserActivation(pharmacyUser.id, !pharmacyUser.is_active)}
                  />
                </View>
              ) : null}
            </View>
            {pharmacyUser.role_id === 3 ? (
              <ActionButton
                title={pharmacyUser.instance_status === 'open' ? t('whatsappConnected') : t('connectWhatsApp')}
                variant={pharmacyUser.instance_status === 'open' ? 'secondary' : 'primary'}
                disabled={pharmacyUser.instance_status === 'open'}
                onPress={() => {
                  setSelectedUserId(pharmacyUser.id);
                }}
              />
            ) : null}
          </Card>
        )) : <Card><EmptyState title={t('emptyUsers')} /></Card>}
      </View>
      {/* WhatsApp connection dialog, displayed over the staff list. */}
      <WhatsAppInstanceModal
        user={selectedUser}
        visible={selectedUserId !== null}
        onClose={closeConnection}
        onConnected={() => void invalidateUsers()}
      />
      <Modal
        visible={Boolean(editingUser)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingUser(null)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-5">
          <View className="w-full max-w-md gap-3 rounded-xl border p-5" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
            <AppText style={{ fontSize: 18, fontWeight: '800' }}>{t('edit')} · {editingUser?.username}</AppText>
            <ErrorBanner message={update.error ? errorMessage(update.error, t('requestFailed')) : ''} />
            <Controller control={editControl} name="username" render={({ field }) => <Field label={t('username')} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={editFormState.errors.username?.message} />} />
            <Controller control={editControl} name="mobile" render={({ field }) => <Field label={t('mobile')} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} keyboardType="phone-pad" error={editFormState.errors.mobile?.message} />} />
            <Controller control={editControl} name="password" render={({ field }) => <Field label={t('newPassword')} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} secureTextEntry error={editFormState.errors.password?.message} />} />
            <AppText muted>{t('passwordBlankHint')}</AppText>
            <ActionButton
              title={t('updateUser')}
              loading={update.isPending}
              onPress={handleEditSubmit((values) => {
                if (editingUser) update.mutate({ id: editingUser.id, values });
              })}
            />
            <ActionButton title={t('cancel')} variant="secondary" disabled={update.isPending} onPress={() => setEditingUser(null)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
