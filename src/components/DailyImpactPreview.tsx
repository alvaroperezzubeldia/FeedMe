import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/src/theme/colors';
import { DailyTargets, NutritionFacts } from '@/src/types/models';

interface DailyImpactPreviewProps {
  title?: string;
  current: NutritionFacts;
  addition: NutritionFacts;
  targets: DailyTargets;
}

function fmt(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function DailyImpactPreview({
  title = 'Cómo quedaría tu día si lo tomas',
  current,
  addition,
  targets,
}: DailyImpactPreviewProps) {
  const { palette } = useAppTheme();

  const rows = [
    {
      label: 'Grasas saturadas',
      before: current.saturatedFatG,
      after: current.saturatedFatG + addition.saturatedFatG,
      target: targets.maxSaturatedFatG,
      unit: 'g',
      mode: 'max' as const,
    },
    {
      label: 'Azúcares añadidos',
      before: current.addedSugarG ?? 0,
      after: (current.addedSugarG ?? 0) + (addition.addedSugarG ?? 0),
      target: targets.maxSugarG,
      unit: 'g',
      mode: 'max' as const,
    },
    {
      label: 'Azúcares naturales',
      before: current.naturalSugarG ?? 0,
      after: (current.naturalSugarG ?? 0) + (addition.naturalSugarG ?? 0),
      target: 0,
      unit: 'g',
      mode: 'info' as const,
    },
    {
      label: 'Fibra',
      before: current.fiberG,
      after: current.fiberG + addition.fiberG,
      target: targets.minFiberG,
      unit: 'g',
      mode: 'min' as const,
    },
    {
      label: 'Proteínas',
      before: current.proteinG,
      after: current.proteinG + addition.proteinG,
      target: targets.minProteinG,
      unit: 'g',
      mode: 'min' as const,
    },
    {
      label: 'Sodio',
      before: current.sodiumMg,
      after: current.sodiumMg + addition.sodiumMg,
      target: targets.maxSodiumMg,
      unit: 'mg',
      mode: 'max' as const,
    },
    {
      label: 'Vitamina D',
      before: current.vitaminDMcg ?? 0,
      after: (current.vitaminDMcg ?? 0) + (addition.vitaminDMcg ?? 0),
      target: targets.minVitaminDMcg,
      unit: 'µg',
      mode: 'min' as const,
    },
  ];

  return (
    <View
      style={[
        styles.box,
        { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
      ]}>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      {rows.map((row) => {
        const ratio = row.target > 0 ? row.after / row.target : 0;
        let statusColor = palette.green;
        if (row.mode === 'info') {
          statusColor = palette.blue;
        } else if (row.mode === 'max') {
          if (ratio > 1) statusColor = palette.red;
          else if (ratio >= 0.8) statusColor = palette.amber;
        } else {
          statusColor = ratio >= 0.9 ? palette.green : palette.lavender;
        }

        return (
          <View key={row.label} style={styles.row}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>{row.label}</Text>
            <Text style={[styles.numbers, { color: palette.textSecondary }]}>
              {fmt(row.before)} →{' '}
              <Text style={{ color: statusColor, fontWeight: '800' }}>{fmt(row.after)}</Text>
              {row.mode === 'info'
                ? ` ${row.unit}`
                : ` / ${row.mode === 'min' ? '≥' : ''}${fmt(row.target)} ${row.unit}`}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  numbers: {
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
});
