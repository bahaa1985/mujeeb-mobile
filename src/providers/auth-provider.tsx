import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { authApi, setUnauthorizedHandler } from '@/api';
import { openNotificationSettings } from '@/notifications';
import { registerPushToken } from '@/registerPushToken';
import { authTokenStorage, userLimitStorage } from '@/storage';
import { useSettings } from '@/providers/settings-provider';
import type { User } from '@/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (mobile: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: React.PropsWithChildren) {
  const { t } = useSettings();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const authOperationId = useRef(0);
  const settingsPromptShown = useRef(false);

  const registerAuthenticatedDevice = useCallback(async () => {
    try {
      const result = await registerPushToken();
      if (result.status === 'settings-required' && !settingsPromptShown.current) {
        settingsPromptShown.current = true;
        Alert.alert(
          t('notificationPermissionTitle'),
          t('notificationPermissionSettingsMessage'),
          [
            {
              text: t('notNow'),
              style: 'cancel',
            },
            {
              text: t('openSettings'),
              onPress: () => {
                void openNotificationSettings().catch((error: unknown) => {
                  console.warn('Could not open notification settings:', error);
                });
              },
            },
          ],
        );
      } else if (result.status === 'permission-denied') {
        console.warn('Notification permission was denied; push token registration was skipped.');
      }
    } catch (error) {
      console.warn('Push registration failed:', error);
    }
  }, [t]);

  useEffect(() => setUnauthorizedHandler(() => {
    authOperationId.current += 1;
    setUser(null);
    setLoading(false);
    void userLimitStorage.clear().catch((error: unknown) => {
      console.warn('Could not clear the stored user limit state:', error);
    });
  }), []);

  useEffect(() => {
    let mounted = true;
    const operationId = ++authOperationId.current;
    void authTokenStorage.get()
      .then(async (token) => {
        if (!token) {
          await userLimitStorage.clear();
          return null;
        }
        const currentUser = await authApi.currentUser();
        if (currentUser.role_id !== 2 && currentUser.role_id !== 3) {
          await authTokenStorage.clear();
          await userLimitStorage.clear();
          return null;
        }
        if (currentUser.role_id === 2) {
          const storedLimits = await userLimitStorage.get();
          const restoredUser = {
            ...currentUser,
            activeUsersCount: currentUser.activeUsersCount ?? storedLimits?.activeUsersCount,
            maxUsers: currentUser.maxUsers ?? storedLimits?.maxUsers,
          };
          if (
            typeof restoredUser.activeUsersCount === 'number' &&
            typeof restoredUser.maxUsers === 'number'
          ) {
            void userLimitStorage.set({
              activeUsersCount: restoredUser.activeUsersCount,
              maxUsers: restoredUser.maxUsers,
            }).catch((error: unknown) => {
              console.warn('Could not persist the refreshed user limit state:', error);
            });
          }
          return restoredUser;
        }
        await userLimitStorage.clear();
        return currentUser;
      })
      .then((currentUser) => {
        if (mounted && operationId === authOperationId.current) {
          setUser(currentUser);
          if (currentUser) {
            void registerAuthenticatedDevice();
          }
        }
      })
      .catch(async () => {
        if (operationId === authOperationId.current) {
          await authTokenStorage.clear();
          if (mounted) setUser(null);
        }
      })
      .finally(() => {
        if (mounted && operationId === authOperationId.current) setLoading(false);
      });
    return () => { mounted = false; };
  }, [registerAuthenticatedDevice]);

  const login = useCallback(async (mobile: string, password: string) => {
    const operationId = ++authOperationId.current;
    setLoading(true);
    try {
      const loggedInUser = await authApi.login(mobile, password);
      if (loggedInUser.role_id !== 2 && loggedInUser.role_id !== 3) {
        if (operationId === authOperationId.current) {
          await authTokenStorage.clear();
          await userLimitStorage.clear();
        }
        throw new Error('This app is for pharmacy admins and staff pharmacists.');
      }
      if (operationId === authOperationId.current) {
        if (
          loggedInUser.role_id === 2 &&
          typeof loggedInUser.activeUsersCount === 'number' &&
          typeof loggedInUser.maxUsers === 'number'
        ) {
          await userLimitStorage.set({
            activeUsersCount: loggedInUser.activeUsersCount,
            maxUsers: loggedInUser.maxUsers,
          });
        } else {
          await userLimitStorage.clear();
        }
        setUser(loggedInUser);
        void registerAuthenticatedDevice();
      }
      return loggedInUser;
    } finally {
      if (operationId === authOperationId.current) setLoading(false);
    }
  }, [registerAuthenticatedDevice]);

  const logout = useCallback(async () => {
    const operationId = ++authOperationId.current;
    try {
      await authApi.logout();
    } finally {
      if (operationId === authOperationId.current) {
        await Promise.all([authTokenStorage.clear(), userLimitStorage.clear()]);
        setUser(null);
      }
    }
  }, []);

  const updateUser = useCallback((updatedUser: User) => {
    setUser(updatedUser);
    if (
      updatedUser.role_id === 2 &&
      typeof updatedUser.activeUsersCount === 'number' &&
      typeof updatedUser.maxUsers === 'number'
    ) {
      void userLimitStorage.set({
        activeUsersCount: updatedUser.activeUsersCount,
        maxUsers: updatedUser.maxUsers,
      }).catch((error: unknown) => {
        console.warn('Could not persist the updated user limit state:', error);
      });
    }
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    login,
    logout,
    updateUser,
  }), [user, loading, login, logout, updateUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
};
