import { create, isAxiosError } from 'axios';
import { Platform } from 'react-native';

import { authTokenStorage } from '@/storage';
import type {
  AppNotification,
  Contact,
  InventoryItem,
  InventoryDashboardMetrics,
  InventoryCreate,
  InventoryPage,
  InventoryUpdate,
  Message,
  MessagePage,
  MostRequestedItem,
  NotificationPage,
  Pharmacy,
  Subscription,
  User,
} from '@/types';

const defaultApiBaseUrl = Platform.OS === 'web' && typeof window !== 'undefined' && window.location
  ? `${window.location.protocol}//${window.location.hostname}:3000`
  : 'http://localhost:3000';

const api = create({
  baseURL: process.env.EXPO_PUBLIC_API_BASE_URL || defaultApiBaseUrl,
  headers: {
    'Content-Type': 'application/json',
    'X-Client-Platform': 'mobile',
  },
  timeout: 30_000,
});

let unauthorizedHandler: (() => void) | null = null;

export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
};

api.interceptors.request.use(async (config) => {
  const token = await authTokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    const requestPath = isAxiosError(error)
      ? error.config?.url?.split('?')[0].replace(/\/+$/, '')
      : undefined;
    if (isAxiosError(error) && error.response?.status === 401 && !requestPath?.endsWith('/login')) {
      try {
        await authTokenStorage.clear();
      } finally {
        unauthorizedHandler?.();
      }
    }
    return Promise.reject(error);
  },
);

const postWithRateLimitRetry = async <T,>(url: string, data: unknown): Promise<T> => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return (await api.post<T>(url, data)).data;
    } catch (error) {
      if (!isAxiosError(error) || error.response?.status !== 429 || attempt >= 3) {
        throw error;
      }

      const retryAfter = Number(error.response.headers['retry-after']);
      const rateLimitReset = Number(error.response.headers['ratelimit-reset']);
      const delaySeconds = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter
        : Number.isFinite(rateLimitReset) && rateLimitReset > 0
          ? rateLimitReset
          : 60;
      await new Promise<void>((resolve) => setTimeout(resolve, delaySeconds * 1000 + 250));
    }
  }
};

export const errorMessage = (error: unknown, fallback: string) => {
  if (isAxiosError(error)) {
    const responseMessage = error.response?.data?.message ?? error.response?.data?.error;
    if (typeof responseMessage === 'string') return responseMessage;
  }
  return error instanceof Error ? error.message : fallback;
};

export const authApi = {
  login: async (mobile: string, password: string) => {
    const { data } = await api.post<{ success?: boolean; user: User; token?: string }>(
      '/login',
      { mobile, password },
    );
    if (!data.token) throw new Error('The server did not return a mobile session token.');
    await authTokenStorage.set(data.token);
    return data.user;
  },
  currentUser: async () => {
    const { data } = await api.get<User>('/me');
    return data;
  },
  logout: () => api.post('/logout'),
};

export const dashboardApi = {
  messages: async () => (await api.get<Message[]>('/messages/pharmacy')).data,
  mostRequestedItem: async () =>
    (await api.get<MostRequestedItem | null>('/messages/most-requested-item')).data,
  inventoryCount: async () => (await api.get<number>('/inventory/pharmacy')).data,
  inventoryDashboardMetrics: async (pharmacyId: number) =>
    (await api.get<InventoryDashboardMetrics>(`/inventory/dashboard-metrics/${pharmacyId}`)).data,
};

export const messagesApi = {
  getContacts: async (userMobile: string) =>
    (await api.get<Contact[]>('/contacts', { params: { userMobile } })).data,
  getBlocked: async () => (await api.get<{ contact_number: string; blocked: boolean }[]>('/contacts/blocked')).data,
  getPage: async (userMobile: string, contactNumber: string, cursorId?: string) =>
    (await api.get<MessagePage>(`/messages/user/${encodeURIComponent(userMobile)}`, {
      params: { contactNumber, cursorId, limit: 20 },
    })).data,
  send: async (contactNumber: string, message: string) =>
    (await api.post<Message>('/messages/new', { to_number: contactNumber, message, message_type: 6 })).data,
  toggleBlock: async (phone: string, block: boolean) =>
    (await api.post('/contacts/toggle-block', { phone, block })).data,
};

export const inventoryApi = {
  count: async () => (await api.get<number>('/inventory/pharmacy')).data,
  list: async (params: { page: number; limit: number; search: string; stock: 'all' | 'in' | 'out' }) =>
    (await api.get<InventoryPage>('/inventory', { params })).data,
  getByDrugCode: async (drugCode: string) =>
    (await api.get<{ data: InventoryItem | null }>('/inventory/search/drug-code', {
      params: { drug_code: drugCode },
    })).data.data,
  completeMissingItemsWithAI: async (items: {
    index: number;
    drug_code?: string | null;
    ar_name: string | null;
    en_name: string | null;
    dosage_form: string | null;
    units_count: number | string | null;
    active_material: string | null;
  }[]) =>
    (await postWithRateLimitRetry<{ items: {
      index: number;
      ar_name: string | null;
      en_name: string | null;
      dosage_form: string | null;
      units_count: number | null;
      active_material: string | null;
    }[] }>('/inventory/complete-missing', { items })).items,
  upload: async (
    rows: Record<string, unknown>[],
    pharmacyId: number,
    onProgress?: (completed: number, total: number) => void,
  ) => {
    const batchSize = 1000;
    let inserted = 0;
    let updated = 0;
    let message = '';

    for (let start = 0; start < rows.length; start += batchSize) {
      const result = await postWithRateLimitRetry<{
        message: string;
        inserted?: number;
        updated?: number;
      }>('/inventory/upload', {
        rows: rows.slice(start, start + batchSize),
        pharmacy_id: pharmacyId,
        notify: start + batchSize >= rows.length,
      });
      inserted += result.inserted ?? 0;
      updated += result.updated ?? 0;
      message = result.message;
      onProgress?.(Math.min(start + batchSize, rows.length), rows.length);
    }

    return { message, inserted, updated };
  },
  create: async (item: InventoryCreate) => {
    const { data } = await api.post<{ data: InventoryItem }>(
      '/inventory',
      item,
    );
    return data;
  },
  update: async (id: string, data: InventoryUpdate) =>
    (await api.patch<{ success: boolean; message: string; data: InventoryItem }>(
      `/inventory/update/${encodeURIComponent(id)}`,
      data,
    )).data,
};

export const notificationsApi = {
  list: async (page: number, pharmacyId: number, limit = 20) =>
    (await api.get<NotificationPage>('/notifications', { params: { page, limit, pharmacyId } })).data,
  markAllRead: () => api.patch('/notifications/read'),
};

export const pharmacyApi = {
  get: async (pharmacyId: number) => (await api.get<Pharmacy>(`/pharmacy/${pharmacyId}`)).data,
  update: async (pharmacyId: number, data: Partial<Pharmacy>) =>
    (await api.patch<Pharmacy>(`/pharmacy/update/${pharmacyId}`, data)).data,
};

export const usersApi = {
  list: async (pharmacyId: number) => (await api.get<User[]>(`/users/all/${pharmacyId}`)).data,
  create: async (data: Pick<User, 'username' | 'mobile' | 'role_id' | 'pharmacy_id'> & { password: string }) =>
    (await api.post<User>('/users/new', data)).data,
  update: async (userId: number, data: Partial<User> & { password?: string }) =>
    (await api.patch<User>(`/users/update/${userId}`, data)).data,
  deactivate: async (userId: number) => api.patch(`/users/deactivate/${userId}`),
  savePushToken: async (fcmToken: string) => api.post('/users/update-fcm-token', { fcmToken }),
};

export const evolutionApi = {
  createInstance: async (data: { user_id: number; instance_name: string; mobile: string }) =>
    (await api.post('/evolution/create', data)).data,
  getPairingCode: async (instanceName: string) =>
    (await api.get<{ pairingCode?: string | null; base64?: string | null }>('/evolution/pairing-code', {
      params: { instance_name: instanceName },
    })).data,
};

export const subscriptionApi = {
  current: async (pharmacyId: number) => {
    const { data } = await api.get<{ data: Subscription[] }>('/subscriptions/list');
    return data.data.find((subscription) => Number(subscription.pharmacy_id) === pharmacyId) ?? null;
  },
};

export const notificationFromData = (notification: AppNotification) => notification.data;

export default api;
