import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { authApi, setUnauthorizedHandler } from '@/api';
import { openNotificationSettings } from '@/notifications';
import { registerPushToken } from '@/registerPushToken';
import { authTokenStorage } from '@/storage';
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
  }), []);

  useEffect(() => {
    let mounted = true;
    const operationId = ++authOperationId.current;
    void authTokenStorage.get()
      .then(async (token) => {
        if (!token) return null;
        const currentUser = await authApi.currentUser();
        if (currentUser.role_id !== 2 && currentUser.role_id !== 3) {
          await authTokenStorage.clear();
          return null;
        }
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
        if (operationId === authOperationId.current) await authTokenStorage.clear();
        throw new Error('This app is for pharmacy admins and staff pharmacists.');
      }
      if (operationId === authOperationId.current) {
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
        await authTokenStorage.clear();
        setUser(null);
      }
    }
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    login,
    logout,
    updateUser: setUser,
  }), [user, loading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
};
