import { View } from 'react-native';

import { ActionButton, AppText, Card, useColors } from '@/ui';

export type InventoryRow = Record<string, unknown>;

interface InventoryUploadSectionProps {
  fileName: string;
  rows: InventoryRow[];
  completionProgress: { completed: number; total: number } | null;
  uploadProgress: { completed: number; total: number } | null;
  uploading: boolean;
  onChooseFile: () => void;
  onUpload: () => void;
  labels: {
    title: string;
    formats: string;
    completion: string;
    uploadProgress: string;
    preview: string;
    upload: string;
  };
}

export function InventoryUploadSection({
  fileName,
  rows,
  completionProgress,
  uploadProgress,
  uploading,
  onChooseFile,
  onUpload,
  labels,
}: InventoryUploadSectionProps) {
  const colors = useColors();

  return (
    <Card>
      <AppText style={{ fontWeight: '700', fontSize: 17 }}>{labels.title}</AppText>
      <AppText muted>{labels.formats}</AppText>
      <ActionButton title={labels.title} variant="secondary" onPress={onChooseFile} />
      {completionProgress ? (
        <AppText muted>{labels.completion}: {completionProgress.completed}/{completionProgress.total}</AppText>
      ) : null}
      {uploadProgress ? (
        <AppText muted>{labels.uploadProgress}: {uploadProgress.completed}/{uploadProgress.total}</AppText>
      ) : null}
      {fileName ? <AppText style={{ fontWeight: '600' }}>{fileName} · {rows.length} rows</AppText> : null}
      {rows.length > 0 ? (
        <>
          <AppText style={{ fontWeight: '700' }}>{labels.preview}</AppText>
          {rows.slice(0, 5).map((row, index) => (
            <View
              key={index}
              style={{
                borderTopWidth: index ? 1 : 0,
                borderColor: colors.border,
                paddingTop: index ? 9 : 0,
                gap: 2,
              }}
            >
              <AppText>{String(row.ar_name || row.en_name || '—')}</AppText>
              <AppText muted>Price {String(row.price ?? '—')} · Quantity {String(row.quantity ?? '—')}</AppText>
            </View>
          ))}
          {rows.length > 5 ? <AppText muted>+ {rows.length - 5} more rows</AppText> : null}
          <ActionButton title={labels.upload} onPress={onUpload} loading={uploading} />
        </>
      ) : null}
    </Card>
  );
}
