import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/src/theme/colors';

interface NutrientBarProps {
  label: string;
  current: number;
  target: number;
  unit: string;
  /**
   * 'max' = mejor mantenerse por debajo (grasas saturadas, azúcares añadidos);
   * 'min' = mejor superar (fibra, vitamina D);
   * 'info' = informativo sin alerta roja (azúcares naturales de fruta entera)
   */
  mode: 'max' | 'min' | 'info';
  /** Tinte pastel opcional */
  tone?: 'default' | 'lavender' | 'peach' | 'blue';
  /** Explicación breve que se despliega al tocar el icono de información */
  infoText?: string;
}

export function NutrientBar({
  label,
  current,
  target,
  unit,
  mode,
  tone = 'default',
  infoText,
}: NutrientBarProps) {
  const { palette } = useAppTheme();
  const [showInfo, setShowInfo] = useState(false);

  const ratio = target > 0 ? current / target : 0;
  const clampedPct = Math.min(Math.max(ratio, 0), 1) * 100;

  let fillColor = palette.green;
  let trackColor = palette.surfaceElevated;

  if (mode === 'info') {
    fillColor = tone === 'blue' ? palette.blue : palette.primary;
    trackColor = tone === 'blue' ? palette.blueSoft : palette.primarySoft;
  } else if (mode === 'max') {
    if (ratio >= 1) {
      fillColor = palette.red;
      trackColor = palette.redSoft;
    } else if (ratio >= 0.75) {
      fillColor = palette.amber;
      trackColor = palette.amberSoft;
    } else if (tone === 'peach') {
      fillColor = palette.peach;
      trackColor = palette.peachSoft;
    } else {
      fillColor = palette.primary;
      trackColor = palette.primarySoft;
    }
  } else {
    if (ratio >= 0.9) {
      fillColor = palette.green;
      trackColor = palette.greenSoft;
    } else if (tone === 'lavender') {
      fillColor = palette.lavender;
      trackColor = palette.lavenderSoft;
    } else if (ratio >= 0.5) {
      fillColor = palette.primary;
      trackColor = palette.primarySoft;
    } else {
      fillColor = palette.blue;
      trackColor = palette.blueSoft;
    }
  }

  const formattedCurrent = Number.isInteger(current) ? String(current) : current.toFixed(1);
  const formattedTarget = Number.isInteger(target) ? String(target) : target.toFixed(1);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.labelGroup}>
          <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
          {infoText && (
            <Pressable
              onPress={() => setShowInfo((prev) => !prev)}
              hitSlop={8}
              accessibilityLabel={`Información sobre ${label}`}>
              <Ionicons
                name={showInfo ? 'information-circle' : 'information-circle-outline'}
                size={16}
                color={showInfo ? palette.primary : palette.textMuted}
              />
            </Pressable>
          )}
        </View>
        <Text style={[styles.values, { color: palette.textSecondary }]}>
          <Text style={{ color: fillColor, fontWeight: '700' }}>{formattedCurrent}</Text>
          {mode === 'info'
            ? ` ${unit} (natural)`
            : ` / ${mode === 'min' ? '≥' : ''}${formattedTarget} ${unit}`}
        </Text>
      </View>

      <View style={[styles.track, { backgroundColor: trackColor }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${clampedPct}%`,
              backgroundColor: fillColor,
            },
          ]}
        />
      </View>

      {showInfo && infoText && (
        <View
          style={[
            styles.infoBubble,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}>
          <Text style={[styles.infoText, { color: palette.textSecondary }]}>{infoText}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 7,
    gap: 8,
  },
  labelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: -0.1,
    flexShrink: 1,
  },
  values: {
    fontSize: 12.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
  infoBubble: {
    marginTop: 7,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  infoText: {
    fontSize: 12,
    lineHeight: 17,
  },
});
