import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/colors';
import { TrafficLight } from '@/src/types/models';

interface VerdictBadgeProps {
  verdict: TrafficLight;
  compact?: boolean;
}

export function VerdictBadge({ verdict, compact = false }: VerdictBadgeProps) {
  const { palette } = useAppTheme();

  const config =
    verdict === 'green'
      ? {
          label: 'Apto',
          icon: 'checkmark-circle' as const,
          bg: palette.greenSoft,
          fg: palette.green,
        }
      : verdict === 'amber'
      ? {
          label: 'Moderación',
          icon: 'alert-circle' as const,
          bg: palette.amberSoft,
          fg: palette.amber,
        }
      : {
          label: 'Evitar',
          icon: 'close-circle' as const,
          bg: palette.redSoft,
          fg: palette.red,
        };

  return (
    <View
      style={[
        styles.badge,
        compact && styles.compactBadge,
        { backgroundColor: config.bg },
      ]}>
      <Ionicons name={config.icon} size={compact ? 14 : 16} color={config.fg} />
      <Text
        style={[
          styles.text,
          compact && styles.compactText,
          { color: config.fg },
        ]}>
        {config.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  compactBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  text: {
    fontSize: 13,
    fontWeight: '700',
  },
  compactText: {
    fontSize: 12,
  },
});
