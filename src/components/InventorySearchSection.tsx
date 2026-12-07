import { Pressable, Text, View } from 'react-native';

import { ActionButton, AppText, ErrorBanner, Field, useColors } from '@/ui';

export type StockFilter = 'all' | 'in' | 'out';

interface InventorySearchSectionProps {
  search: string;
  onSearchChange: (value: string) => void;
  onSearch: () => void;
  drugCode: string;
  onDrugCodeChange: (value: string) => void;
  onSearchByDrugCode: () => void;
  loading: boolean;
  error: string;
  stock: StockFilter;
  filterOptions: { value: StockFilter; label: string }[];
  filterOptionsOpen: boolean;
  direction: 'ltr' | 'rtl';
  onToggleFilterOptions: () => void;
  onSelectStock: (stock: StockFilter) => void;
  page: number;
  lastPage: number;
  pageInput: string;
  onPageInputChange: (value: string) => void;
  onGoToPage: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  labels: {
    title: string;
    searchInventory: string;
    searchButton: string;
    drugCode: string;
    searchByDrugCode: string;
    inventoryPage: string;
    goToPage: string;
    previous: string;
    next: string;
  };
}

export function InventorySearchSection({
  search,
  onSearchChange,
  onSearch,
  drugCode,
  onDrugCodeChange,
  onSearchByDrugCode,
  loading,
  error,
  stock,
  filterOptions,
  filterOptionsOpen,
  direction,
  onToggleFilterOptions,
  onSelectStock,
  page,
  lastPage,
  pageInput,
  onPageInputChange,
  onGoToPage,
  onPreviousPage,
  onNextPage,
  labels,
}: InventorySearchSectionProps) {
  const colors = useColors();

  return (
    <>
      <AppText style={{ fontWeight: '700', fontSize: 17 }}>{labels.title}</AppText>
      <Field
        label={labels.searchInventory}
        value={search}
        onChangeText={onSearchChange}
        autoCapitalize="none"
        onSubmitEditing={onSearch}
        returnKeyType="search"
      />
      <ActionButton title={labels.searchButton} onPress={onSearch} loading={loading} />
      <Field
        label={labels.drugCode}
        value={drugCode}
        onChangeText={onDrugCodeChange}
        autoCapitalize="none"
        onSubmitEditing={onSearchByDrugCode}
        returnKeyType="search"
      />
      <ActionButton title={labels.searchByDrugCode} onPress={onSearchByDrugCode} loading={loading} />
      <ErrorBanner message={error} />
      <View style={{ gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: filterOptionsOpen }}
          onPress={onToggleFilterOptions}
          style={{
            minHeight: 48,
            flexDirection: direction === 'rtl' ? 'row-reverse' : 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderRadius: 12,
            borderWidth: 1,
            borderColor: filterOptionsOpen ? colors.primary : colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 14,
          }}
        >
          <Text style={{ color: colors.text, fontWeight: '600' }}>
            {filterOptions.find((option) => option.value === stock)?.label}
          </Text>
          <Text style={{ color: colors.muted }}>{filterOptionsOpen ? '▲' : '▼'}</Text>
        </Pressable>
        {filterOptionsOpen ? (
          <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.surface, overflow: 'hidden' }}>
            {filterOptions.map((option) => {
              const selected = stock === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => onSelectStock(option.value)}
                  style={{
                    minHeight: 48,
                    justifyContent: 'center',
                    paddingHorizontal: 14,
                    borderBottomWidth: option.value === 'out' ? 0 : 1,
                    borderBottomColor: colors.border,
                    backgroundColor: selected ? colors.primarySoft : colors.surface,
                  }}
                >
                  <Text style={{ color: selected ? colors.primary : colors.text, fontWeight: selected ? '700' : '500' }}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
      {lastPage > 1 ? (
        <View style={{ gap: 8 }}>
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1">
              <ActionButton title={labels.previous} variant="secondary" disabled={page <= 1 || loading} onPress={onPreviousPage} />
            </View>
            <AppText muted>{page} / {lastPage}</AppText>
            <View className="flex-1">
              <ActionButton title={labels.next} variant="secondary" disabled={page >= lastPage || loading} onPress={onNextPage} />
            </View>
          </View>
          <View className="flex-row items-end gap-3">
            <View className="flex-1">
              <Field
                label={labels.inventoryPage}
                value={pageInput}
                onChangeText={onPageInputChange}
                keyboardType="number-pad"
                onSubmitEditing={onGoToPage}
                returnKeyType="go"
              />
            </View>
            <View className="flex-1">
              <ActionButton title={labels.goToPage} variant="secondary" disabled={loading} onPress={onGoToPage} />
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}
