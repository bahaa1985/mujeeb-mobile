import { isAxiosError } from 'axios';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as XLSX from 'xlsx';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { errorMessage, inventoryApi } from '@/api';
import { InventoryCreateItemSection, type InventoryDraft } from '@/components/InventoryCreateItemSection';
import { InventorySearchSection, type StockFilter } from '@/components/InventorySearchSection';
import { InventoryUploadSection, type InventoryRow } from '@/components/InventoryUploadSection';
import { parseInventorySpreadsheet } from '@/inventory-import';
import { useAuth } from '@/providers/auth-provider';
import { useSettings } from '@/providers/settings-provider';
import type { InventoryCreate, InventoryItem, InventoryPage, InventoryUpdate } from '@/types';
import { ActionButton, AppText, Card, EmptyState, ErrorBanner, Field, LoadingInline, PageHeader, Screen, useColors } from '@/ui';

const createInventoryDraft = (item: InventoryItem): InventoryDraft => ({
  en_name: item.en_name ?? '',
  ar_name: item.ar_name ?? '',
  active_material: item.active_material ?? item.active ?? '',
  dosage_form: item.dosage_form ?? item.form_dosage ?? '',
  drug_type: item.drug_type ?? '',
  price: item.price === null ? '' : String(item.price),
  units_count: item.units_count === null ? '' : String(item.units_count),
  quantity: item.quantity !== null && item.quantity > 0 ? 1 : 0,
});

const createEmptyInventoryDraft = (): InventoryDraft => ({
  en_name: '',
  ar_name: '',
  active_material: '',
  dosage_form: '',
  drug_type: '',
  price: '',
  units_count: '',
  quantity: 0,
});

export default function InventoryScreen() {
  const { user } = useAuth();
  const { t, direction } = useSettings();
  const colors = useColors();
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [completionProgress, setCompletionProgress] = useState<{ completed: number; total: number } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ completed: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [editError, setEditError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [drugCode, setDrugCode] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState<string | null>(null);
  const [submittedDrugCode, setSubmittedDrugCode] = useState<string | null>(null);
  const [stock, setStock] = useState<StockFilter>('all');
  const [filterOptionsOpen, setFilterOptionsOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [inventoryPage, setInventoryPage] = useState<InventoryPage | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState('');
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editDraft, setEditDraft] = useState<InventoryDraft | null>(null);
  const [newItemDraft, setNewItemDraft] = useState<InventoryDraft | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const inventoryRequestId = useRef(0);

  const count = useQuery({
    queryKey: ['inventory-count', user?.pharmacy_id],
    enabled: Boolean(user?.pharmacy_id),
    queryFn: inventoryApi.count,
  });
  const loadInventory = async (targetPage: number, targetSearch: string, targetStock: StockFilter) => {
    const requestId = ++inventoryRequestId.current;
    setInventoryLoading(true);
    setInventoryError('');
    try {
      const result = await inventoryApi.list({
        page: targetPage,
        limit: 20,
        search: targetSearch,
        stock: targetStock,
      });
      if (requestId !== inventoryRequestId.current) return;
      setInventoryPage(result);
      setPage(targetPage);
      setPageInput(String(targetPage));
      setSubmittedSearch(targetSearch);
      setSubmittedDrugCode(null);
      setStock(targetStock);
    } catch (reason) {
      if (requestId === inventoryRequestId.current) {
        setInventoryError(errorMessage(reason, t('requestFailed')));
      }
    } finally {
      if (requestId === inventoryRequestId.current) setInventoryLoading(false);
    }
  };
  const loadInventoryByDrugCode = async (targetDrugCode: string) => {
    const requestId = ++inventoryRequestId.current;
    setInventoryLoading(true);
    setInventoryError('');
    try {
      const item = await inventoryApi.getByDrugCode(targetDrugCode);
      if (requestId !== inventoryRequestId.current) return;
      setInventoryPage({
        data: item ? [item] : [],
        meta: { total: item ? 1 : 0, page: 1, limit: 20, lastPage: 1 },
      });
      setPage(1);
      setPageInput('1');
      setSubmittedSearch(null);
      setSubmittedDrugCode(targetDrugCode);
    } catch (reason) {
      if (requestId === inventoryRequestId.current) {
        setInventoryError(errorMessage(reason, t('requestFailed')));
      }
    } finally {
      if (requestId === inventoryRequestId.current) setInventoryLoading(false);
    }
  };

  const upload = useMutation({
    mutationFn: () => inventoryApi.upload(
      rows,
      user!.pharmacy_id,
      (completed, total) => setUploadProgress({ completed, total }),
    ),
    onSuccess: async () => {
      setSuccess(t('uploadSuccess'));
      setError('');
      setUploadProgress(null);
      setRows([]);
      setFileName('');
      setPage(1);
      setPageInput('1');
      setInventoryPage(null);
      setSubmittedSearch(null);
      setSubmittedDrugCode(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['inventory-count'] }),
      ]);
    },
    onError: (reason) => {
      setSuccess('');
      setUploadProgress(null);
      setError(
        isAxiosError(reason) && reason.response?.status === 429
          ? t('uploadLimit')
          : errorMessage(reason, t('requestFailed')),
      );
    },
  });

  const updateItem = useMutation({
    mutationFn: ({ id, data }: { id: string; data: InventoryUpdate }) => inventoryApi.update(id, data),
    onSuccess: async () => {
      setSuccess(t('inventoryItemUpdated'));
      setError('');
      setEditError('');
      setEditingItem(null);
      setEditDraft(null);
      await queryClient.invalidateQueries({ queryKey: ['inventory-count'] });
      if (submittedDrugCode !== null) await loadInventoryByDrugCode(submittedDrugCode);
      else if (submittedSearch !== null) await loadInventory(page, submittedSearch, stock);
    },
    onError: (reason) => {
      setSuccess('');
      setEditError(errorMessage(reason, t('requestFailed')));
    },
  });

  const createItem = useMutation({
    mutationFn: (data: InventoryCreate) => inventoryApi.create(data),
    onSuccess: async () => {
      setSuccess(t('inventoryItemCreated'));
      setError('');
      setNewItemDraft(null);
      await queryClient.invalidateQueries({ queryKey: ['inventory-count'] });
      if (submittedDrugCode !== null) await loadInventoryByDrugCode(submittedDrugCode);
      else await loadInventory(1, submittedSearch ?? '', stock);
    },
    onError: (reason) => {
      setSuccess('');
      setError(errorMessage(reason, t('requestFailed')));
    },
  });

  const chooseFile = async () => {
    setError('');
    setSuccess('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
          'text/csv',
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const extension = asset.name.toLowerCase().split('.').pop();
      if (!['xlsx', 'xls', 'csv'].includes(extension ?? '')) {
        setError(t('fileTypeError'));
        return;
      }
      const base64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const workbook = XLSX.read(base64, { type: 'base64' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
        header: 1,
        raw: true,
        blankrows: false,
      });
      const inventoryExists = (await inventoryApi.count()) > 0;
      setCompletionProgress(null);
      const parsed = await parseInventorySpreadsheet(sheetRows, {
        inventoryExists,
        onCompletionProgress: (completed, total) => setCompletionProgress({ completed, total }),
      });
      if (!parsed.rows.length) throw new Error('No inventory rows were found in the selected file.');
      setCompletionProgress(null);
      setFileName(asset.name);
      setRows(parsed.rows);
    } catch (reason) {
      setCompletionProgress(null);
      setError(errorMessage(reason, t('requestFailed')));
      setRows([]);
      setFileName('');
    }
  };

  const filterOptions: { value: StockFilter; label: string }[] = [
    { value: 'all', label: t('allStock') },
    { value: 'in', label: t('inStock') },
    { value: 'out', label: t('outOfStock') },
  ];
  const beginEditing = (item: InventoryItem) => {
    setError('');
    setEditError('');
    setSuccess('');
    setEditingItem(item);
    setEditDraft(createInventoryDraft(item));
    requestAnimationFrame(() => scrollViewRef.current?.scrollToEnd({ animated: true }));
  };

  const searchInventory = () => {
    setEditingItem(null);
    setEditDraft(null);
    void loadInventory(1, search.trim(), stock);
  };

  const searchInventoryByDrugCode = () => {
    setEditingItem(null);
    setEditDraft(null);
    const code = drugCode.trim();
    if (!code) return;
    void loadInventoryByDrugCode(code);
  };

  const goToInventoryPage = () => {
    const targetPage = Number(pageInput.trim());
    if (!Number.isInteger(targetPage) || targetPage < 1 || !inventoryPage || targetPage > inventoryPage.meta.lastPage) {
      setInventoryError(t('invalidInventoryPage'));
      return;
    }
    void loadInventory(targetPage, submittedSearch ?? '', stock);
  };

  const changeDraft = <K extends keyof InventoryDraft>(field: K, value: InventoryDraft[K]) => {
    setEditDraft((current) => current ? { ...current, [field]: value } : current);
  };

  const saveInventoryItem = () => {
    if (!editingItem || !editDraft) return;

    const price = editDraft.price.trim() === '' ? null : Number(editDraft.price);
    const unitsCount = editDraft.units_count.trim() === '' ? null : Number(editDraft.units_count);
    if ((price !== null && !Number.isFinite(price)) || (unitsCount !== null && !Number.isFinite(unitsCount))) {
      setEditError(t('invalidInventoryNumber'));
      return;
    }

    const data: InventoryUpdate = {
      en_name: editDraft.en_name.trim() || null,
      ar_name: editDraft.ar_name.trim() || null,
      active_material: editDraft.active_material.trim() || null,
      dosage_form: editDraft.dosage_form.trim() || null,
      drug_type: editDraft.drug_type.trim() || null,
      price,
      units_count: unitsCount,
      quantity: editDraft.quantity,
    };
    updateItem.mutate({ id: editingItem.id, data });
  };

  const saveNewInventoryItem = () => {
    if (!newItemDraft) return;
    const price = newItemDraft.price.trim() === '' ? null : Number(newItemDraft.price);
    const unitsCount = newItemDraft.units_count.trim() === '' ? null : Number(newItemDraft.units_count);
    if ((price !== null && !Number.isFinite(price)) || (unitsCount !== null && !Number.isFinite(unitsCount))) {
      setError(t('invalidInventoryNumber'));
      return;
    }
    if (!newItemDraft.ar_name.trim() && !newItemDraft.en_name.trim()) {
      setError(t('inventoryNameRequired'));
      return;
    }
    const data: InventoryCreate = {
      en_name: newItemDraft.en_name.trim() || null,
      ar_name: newItemDraft.ar_name.trim() || null,
      active_material: newItemDraft.active_material.trim() || null,
      dosage_form: newItemDraft.dosage_form.trim() || null,
      drug_type: newItemDraft.drug_type.trim() || null,
      price,
      units_count: unitsCount,
      quantity: newItemDraft.quantity,
    };
    setError('');
    createItem.mutate(data);
  };

  return (
    <Screen scrollViewRef={scrollViewRef}>
      <PageHeader title={t('inventory')} subtitle={t('uploadSubtitle')} />
      <Card>
        <AppText muted>{t('currentInventory')}</AppText>
        {count.isLoading ? <LoadingInline /> : count.isError ? (
          <ErrorBanner message={t('requestFailed')} />
        ) : (
          <Text style={{ color: colors.text, fontSize: 30, fontWeight: '800' }}>{count.data ?? 0}</Text>
        )}
      </Card>
      {/* Inventory spreadsheet upload section directly below the item count. */}
      <InventoryUploadSection
        fileName={fileName}
        rows={rows}
        completionProgress={completionProgress}
        uploadProgress={uploadProgress}
        uploading={upload.isPending}
        onChooseFile={() => void chooseFile()}
        onUpload={() => upload.mutate()}
        labels={{
          title: t('chooseFile'),
          formats: 'Supported formats: .xlsx, .xls, .csv',
          completion: t('aiCompletionProgress'),
          uploadProgress: t('uploadProgress'),
          preview: 'Preview',
          upload: t('upload'),
        }}
      />
      {/* New inventory item form below the upload section. */}
      <InventoryCreateItemSection
        draft={newItemDraft}
        setDraft={setNewItemDraft}
        error={error}
        saving={createItem.isPending}
        onStart={() => setNewItemDraft(createEmptyInventoryDraft())}
        onSave={saveNewInventoryItem}
        onCancel={() => setNewItemDraft(null)}
      />
      <ErrorBanner message={error} />
      {success ? <Text style={{ color: colors.success, fontWeight: '600' }}>{success}</Text> : null}
      {/* Search, stock filters, and pagination before the inventory results. */}
      <InventorySearchSection
        search={search}
        onSearchChange={setSearch}
        onSearch={searchInventory}
        drugCode={drugCode}
        onDrugCodeChange={setDrugCode}
        onSearchByDrugCode={searchInventoryByDrugCode}
        loading={inventoryLoading}
        error={inventoryError}
        stock={stock}
        filterOptions={filterOptions}
        filterOptionsOpen={filterOptionsOpen}
        direction={direction}
        onToggleFilterOptions={() => setFilterOptionsOpen((open) => !open)}
        onSelectStock={(nextStock) => {
          setStock(nextStock);
          setFilterOptionsOpen(false);
          if (submittedDrugCode !== null) void loadInventoryByDrugCode(submittedDrugCode);
          else if (submittedSearch !== null) void loadInventory(1, submittedSearch, nextStock);
        }}
        page={page}
        lastPage={inventoryPage?.meta.lastPage ?? 1}
        pageInput={pageInput}
        onPageInputChange={setPageInput}
        onGoToPage={goToInventoryPage}
        onPreviousPage={() => void loadInventory(page - 1, submittedSearch ?? '', stock)}
        onNextPage={() => void loadInventory(page + 1, submittedSearch ?? '', stock)}
        labels={{
          title: t('currentInventory'),
          searchInventory: t('searchInventory'),
          searchButton: t('searchButton'),
          drugCode: t('drugCode'),
          searchByDrugCode: t('searchByDrugCode'),
          inventoryPage: t('inventoryPage'),
          goToPage: t('goToPage'),
          previous: t('previous'),
          next: t('next'),
        }}
      />
      {inventoryLoading ? <LoadingInline /> : inventoryPage?.data.length ? (
        <View className="gap-2">
          {inventoryPage.data.map((item) => (
            <Card key={item.id}>
              <AppText style={{ fontWeight: '700' }}>{item.ar_name || item.en_name || '—'}</AppText>
              {item.en_name && item.ar_name ? <AppText muted>{item.en_name}</AppText> : null}
              {item.active_material ? <AppText muted>{item.active_material}</AppText> : null}
              <AppText muted>{t('drugCode')}: {item.drug_code || '—'}</AppText>
              <View className="flex-row justify-between gap-3">
                <AppText muted>{item.quantity !== null && item.quantity > 0 ? t('inStock') : t('outOfStock')}</AppText>
                <AppText muted>{item.price === null ? '—' : `${item.price}`}</AppText>
              </View>
              {item.dosage_form || item.drug_type ? <AppText muted>{[item.dosage_form, item.drug_type].filter(Boolean).join(' · ')}</AppText> : null}
              <ActionButton title={t('editInventoryItem')} variant="secondary" onPress={() => beginEditing(item)} />
            </Card>
          ))}
        </View>
      ) : inventoryPage ? <EmptyState title={t('emptyInventory')} /> : null}
      {editingItem && editDraft ? (
        <View key={editingItem.id} onLayout={() => scrollViewRef.current?.scrollToEnd({ animated: true })}>
          <Card>
            <PageHeader title={`${t('editingInventoryItem')}: ${editingItem.ar_name || editingItem.en_name || editingItem.id}`} />
            <AppText muted>{t('drugCode')}: {editingItem.drug_code || '—'}</AppText>
            <Field label={t('englishName')} value={editDraft.en_name} onChangeText={(value) => changeDraft('en_name', value)} />
            <Field label={t('arabicName')} value={editDraft.ar_name} onChangeText={(value) => changeDraft('ar_name', value)} />
            <Field label={t('activeMaterial')} value={editDraft.active_material} onChangeText={(value) => changeDraft('active_material', value)} />
            <Field label={t('dosageForm')} value={editDraft.dosage_form} onChangeText={(value) => changeDraft('dosage_form', value)} />
            {/* <Field label={t('drugType')} value={editDraft.drug_type} onChangeText={(value) => changeDraft('drug_type', value)} /> */}
            <Field label={t('price')} value={editDraft.price} keyboardType="decimal-pad" onChangeText={(value) => changeDraft('price', value)} />
            <Field label={t('unitsCount')} value={editDraft.units_count} keyboardType="decimal-pad" onChangeText={(value) => changeDraft('units_count', value)} />
            <AppText style={{ fontWeight: '700' }}>{t('availability')}</AppText>
            <ErrorBanner message={editError} />
            <View className="flex-row gap-2">
              {([{ value: 1, label: t('inStock') }, { value: 0, label: t('outOfStock') }] as const).map((option) => {
                const selected = editDraft.quantity === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => changeDraft('quantity', option.value)}
                    className="flex-1 items-center rounded-lg border px-2 py-3"
                    style={{
                      borderRadius:12, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 8, marginVertical: 8,
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primarySoft : colors.surface,
                    }}
                  >
                    <Text style={{ color: selected ? colors.primary : colors.text, fontWeight: '600', textAlign: 'center' }}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ActionButton title={t('saveInventoryItem')} onPress={saveInventoryItem} loading={updateItem.isPending} />
            <ActionButton
              title={t('cancel')}
              variant="secondary"
              disabled={updateItem.isPending}
              onPress={() => {
                setEditingItem(null);
                setEditDraft(null);
                setError('');
                setEditError('');
              }}
            />
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}
