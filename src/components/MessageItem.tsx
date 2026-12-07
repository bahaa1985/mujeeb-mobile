import { Image, Text, View } from 'react-native';

import type { Message } from '@/types';
import { useColors } from '@/ui';

interface MessageItemProps {
  message: Message;
  own: boolean;
}

export function MessageItem({ message, own }: MessageItemProps) {
  const colors = useColors();
  const captionText = (message.message ?? '').replace(/\[صورة\]/g, '').trim();

  return (
    <View style={{ alignItems: own ? 'flex-end' : 'flex-start' }}>
      <View style={{
        maxWidth: '88%',
        padding: 11,
        borderRadius: 12,
        backgroundColor: own ? colors.primarySoft : colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      }}>
        {message.image_url ? (
          <Image
            source={{ uri: message.image_url }}
            style={{ width: 210, height: 170, borderRadius: 8, marginBottom: 6 }}
            resizeMode="cover"
          />
        ) : null}
        {captionText ? (
          <Text style={{ color: colors.text, textAlign: 'left', writingDirection: 'auto' }}>
            {captionText}
          </Text>
        ) : null}
        <Text style={{ color: colors.muted, fontSize: 10, marginTop: 5, textAlign: 'right' }}>
          {new Date(message.created_at).toLocaleTimeString()}
        </Text>
      </View>
    </View>
  );
}
