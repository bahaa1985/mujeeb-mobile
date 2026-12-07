import { Pressable, View } from 'react-native';

import type { Contact } from '@/types';
import { ActionButton, AppText, Card, EmptyState, ErrorBanner, Field, LoadingInline } from '@/ui';

interface ContactsListProps {
  contacts: Contact[];
  search: string;
  onSearchChange: (value: string) => void;
  blockedNumbers: ReadonlySet<string>;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onSelect: (contact: Contact) => void;
  labels: {
    search: string;
    requestFailed: string;
    retry: string;
    empty: string;
  };
}

export function ContactsList({
  contacts,
  search,
  onSearchChange,
  blockedNumbers,
  loading,
  error,
  onRetry,
  onSelect,
  labels,
}: ContactsListProps) {
  return (
    <>
      <Field
        label={labels.search}
        value={search}
        onChangeText={onSearchChange}
        autoCapitalize="none"
      />
      {loading ? <LoadingInline /> : error ? (
        <Card>
          <ErrorBanner message={labels.requestFailed} />
          <ActionButton title={labels.retry} onPress={onRetry} />
        </Card>
      ) : contacts.length === 0 ? (
        <EmptyState title={labels.empty} />
      ) : (
        <View style={{ gap: 8 }}>
          {contacts.map((contact) => (
            <Pressable key={contact.id} onPress={() => onSelect(contact)}>
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  {contact.contact_name
                    ? <AppText style={{ fontWeight: '700' }}>{contact.contact_name}</AppText>
                    : <AppText>{contact.contact_mobile}</AppText>}
                </View>
                {blockedNumbers.has(contact.contact_mobile) ? <AppText muted>●</AppText> : null}
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </>
  );
}
