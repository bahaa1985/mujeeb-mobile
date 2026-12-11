import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, Text, View } from 'react-native';

import { errorMessage, evolutionApi } from '@/api';
import type { User } from '@/types';
import { ActionButton, AppText, ErrorBanner, LoadingInline, useColors } from '@/ui';
import { useSettings } from '@/providers/settings-provider';

interface WhatsAppInstanceModalProps {
  user: User | null;
  visible: boolean;
  onClose: () => void;
  onConnected: () => void;
}

export function WhatsAppInstanceModal({ user, visible, onClose, onConnected }: WhatsAppInstanceModalProps) {
  const { t } = useSettings();
  const colors = useColors();
  const [connectionMethod, setConnectionMethod] = useState<'qr' | 'code'>('qr');
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [pairingTimer, setPairingTimer] = useState(0);

  useEffect(() => {
    if (pairingTimer <= 0) return;
    const timeout = setTimeout(() => setPairingTimer((timer) => Math.max(timer - 1, 0)), 1000);
    return () => clearTimeout(timeout);
  }, [pairingTimer]);

  const connectWhatsApp = useMutation({
    mutationFn: async (target: User) => {
      const instanceName = target.instance_name?.split(' ')?.join('_') || `${target.username.split(' ')?.join('_')}_${target.id}`;
      if (!target.instance_name) {
        await evolutionApi.createInstance({
          user_id: target.id,
          instance_name: instanceName,
          mobile: target.mobile,
        });
      }
      const pairing = await evolutionApi.getPairingCode(instanceName);
      if (!pairing.pairingCode && !pairing.base64) {
        throw new Error(t('pairingUnavailable'));
      }
      return pairing;
    },
    onSuccess: async (pairing) => {
      setPairingCode(pairing.pairingCode ?? null);
      setQrCode(pairing.base64
        ? pairing.base64.startsWith('data:')
          ? pairing.base64
          : `data:image/png;base64,${pairing.base64}`
        : null);
      setConnectionMethod(pairing.base64 ? 'qr' : 'code');
      setPairingTimer(60);
      onConnected();
    },
    onError: onConnected,
  });

  const clearPairing = () => {
    setPairingCode(null);
    setQrCode(null);
    setPairingTimer(0);
    connectWhatsApp.reset();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-5">
        <View className="w-full max-w-md gap-4 rounded-xl border p-5" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
          <AppText style={{ fontSize: 18, fontWeight: '800' }}>
            {user?.username} · {t('whatsappInstance')}
          </AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText muted>{t('whatsappStatus')}</AppText>
            <Text style={{
              color: user?.instance_status === 'open' ? colors.success : colors.warning,
              fontWeight: '700',
            }}>
              {user?.instance_status === 'open' ? t('whatsappConnected') : t('whatsappDisconnected')}
            </Text>
          </View>
          <ErrorBanner message={connectWhatsApp.error ? errorMessage(connectWhatsApp.error, t('requestFailed')) : ''} />
          {user?.instance_status === 'open' ? (
            <AppText style={{ color: colors.success, textAlign: 'center', fontWeight: '700' }}>
              {t('whatsappConnected')}
            </AppText>
          ) : (
            <>
              <AppText muted>{t('whatsappLinkInstructions')}</AppText>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['qr', 'code'] as const).map((method) => (
                  <Pressable
                    key={method}
                    disabled={method === 'qr' ? !qrCode : !pairingCode}
                    onPress={() => setConnectionMethod(method)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: 10,
                      borderRadius: 9,
                      borderWidth: 1,
                      borderColor: connectionMethod === method ? colors.primary : colors.border,
                      backgroundColor: connectionMethod === method ? colors.primarySoft : colors.surface,
                      opacity: (method === 'qr' ? !qrCode : !pairingCode) ? 0.45 : 1,
                    }}
                  >
                    <Text style={{ color: connectionMethod === method ? colors.primary : colors.text, fontWeight: '700' }}>
                      {method === 'qr' ? t('scanQrCode') : t('pairingCode')}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={{
                minHeight: 190,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                padding: 14,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.background,
              }}>
                {connectWhatsApp.isPending ? <LoadingInline /> : pairingTimer > 0 && connectionMethod === 'qr' && qrCode ? (
                  <Image source={{ uri: qrCode }} style={{ width: 190, height: 190 }} resizeMode="contain" />
                ) : pairingTimer > 0 && connectionMethod === 'code' && pairingCode ? (
                  <>
                    <AppText muted>{t('pairingCode')}</AppText>
                    <Text selectable style={{ color: colors.text, fontSize: 27, fontWeight: '800', letterSpacing: 4 }}>
                      {pairingCode}
                    </Text>
                  </>
                ) : (
                  <AppText muted style={{ textAlign: 'center' }}>
                    {pairingTimer === 0 && (pairingCode || qrCode) ? t('pairingExpired') : t('connectionMethodUnavailable')}
                  </AppText>
                )}
                {pairingTimer > 0 ? (
                  <AppText muted>{t('expiresIn')} {Math.floor(pairingTimer / 60)}:{String(pairingTimer % 60).padStart(2, '0')}</AppText>
                ) : null}
              </View>
              <ActionButton
                title={pairingTimer > 0 ? t('refreshPairing') : t('connectWhatsApp')}
                loading={connectWhatsApp.isPending}
                onPress={() => {
                  clearPairing();
                  if (user) connectWhatsApp.mutate(user);
                }}
              />
            </>
          )}
          <ActionButton
            title={t('close')}
            variant="secondary"
            onPress={() => {
              clearPairing();
              onClose();
            }}
          />
        </View>
      </View>
    </Modal>
  );
}
