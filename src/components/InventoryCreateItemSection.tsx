import type { Dispatch, SetStateAction } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useSettings } from '@/providers/settings-provider';
import { ActionButton, AppText, Card, ErrorBanner, Field, useColors } from '@/ui';

export interface InventoryDraft {
  en_name: string;
  ar_name: string;
  active_material: string;
  dosage_form: string;
  drug_type: string;
  price: string;
  units_count: string;
  quantity: 0 | 1;
}

interface InventoryCreateItemSectionProps {
  draft: InventoryDraft | null;
  setDraft: Dispatch<SetStateAction<InventoryDraft | null>>;
  error: string;
  saving: boolean;
  onStart: () => void;
  onSave: () => void;
  onCancel: () => void;
}

export function InventoryCreateItemSection({
  draft,
  setDraft,
  error,
  saving,
  onStart,
  onSave,
  onCancel,
}: InventoryCreateItemSectionProps) {
  const { t } = useSettings();
  const colors = useColors();

  return (
    <Card>
      <AppText style={{ fontWeight: '700', fontSize: 17 }}>{t('addInventoryItem')}</AppText>
      <AppText muted>{t('drugCode')}: —</AppText>
      {draft ? (
        <>
          <Field label={t('englishName')} value={draft.en_name} onChangeText={(value) => setDraft((current) => current ? { ...current, en_name: value } : current)} />
          <Field label={t('arabicName')} value={draft.ar_name} onChangeText={(value) => setDraft((current) => current ? { ...current, ar_name: value } : current)} />
          <Field label={t('activeMaterial')} value={draft.active_material} onChangeText={(value) => setDraft((current) => current ? { ...current, active_material: value } : current)} />
          <Field label={t('dosageForm')} value={draft.dosage_form} onChangeText={(value) => setDraft((current) => current ? { ...current, dosage_form: value } : current)} />
          <Field label={t('drugType')} value={draft.drug_type} onChangeText={(value) => setDraft((current) => current ? { ...current, drug_type: value } : current)} />
          <Field label={t('price')} value={draft.price} keyboardType="decimal-pad" onChangeText={(value) => setDraft((current) => current ? { ...current, price: value } : current)} />
          <Field label={t('unitsCount')} value={draft.units_count} keyboardType="decimal-pad" onChangeText={(value) => setDraft((current) => current ? { ...current, units_count: value } : current)} />
          <AppText style={{ fontWeight: '700' }}>{t('availability')}</AppText>
          <View className="flex-row gap-2">
            {([{ value: 1, label: t('inStock') }, { value: 0, label: t('outOfStock') }] as const).map((option) => (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected: draft.quantity === option.value }}
                onPress={() => setDraft((current) => current ? { ...current, quantity: option.value } : current)}
                className="flex-1 items-center rounded-lg border px-2 py-3"
                style={{
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingVertical: 12,
                  paddingHorizontal: 8,
                  marginVertical: 8,
                  borderColor: draft.quantity === option.value ? colors.primary : colors.border,
                  backgroundColor: draft.quantity === option.value ? colors.primarySoft : colors.surface,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '600', textAlign: 'center' }}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
          <ErrorBanner message={error} />
          <ActionButton title={t('saveInventoryItem')} onPress={onSave} loading={saving} />
          <ActionButton title={t('cancel')} variant="secondary" disabled={saving} onPress={onCancel} />
        </>
      ) : (
        <ActionButton title={t('addInventoryItem')} variant="secondary" onPress={onStart} />
      )}
    </Card>
  );
}
