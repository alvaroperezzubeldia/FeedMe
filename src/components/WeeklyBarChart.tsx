import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { WeeklyDaySummary } from '@/src/domain/weeklySummary';
import { AppPalette, useAppTheme } from '@/src/theme/colors';
import { DailyTargets, NutritionFacts } from '@/src/types/models';

type MetricKey =
  | 'saturatedFatG'
  | 'addedSugarG'
  | 'fiberG'
  | 'calories'
  | 'vitaminDMcg'
  | 'proteinG'
  | 'sodiumMg';

interface MetricConfig {
  key: MetricKey;
  label: string;
  unit: string;
  mode: 'max' | 'min';
  decimals: number;
  getTarget: (targets: DailyTargets) => number;
  getValue: (totals: NutritionFacts) => number;
}

const METRICS: MetricConfig[] = [
  {
    key: 'saturatedFatG',
    label: 'Grasas saturadas',
    unit: 'g',
    mode: 'max',
    decimals: 1,
    getTarget: (t) => t.maxSaturatedFatG,
    getValue: (n) => n.saturatedFatG,
  },
  {
    key: 'addedSugarG',
    label: 'Azúcares añadidos',
    unit: 'g',
    mode: 'max',
    decimals: 1,
    getTarget: (t) => t.maxSugarG,
    getValue: (n) => n.addedSugarG,
  },
  {
    key: 'fiberG',
    label: 'Fibra',
    unit: 'g',
    mode: 'min',
    decimals: 1,
    getTarget: (t) => t.minFiberG,
    getValue: (n) => n.fiberG,
  },
  {
    key: 'calories',
    label: 'Calorías',
    unit: 'kcal',
    mode: 'max',
    decimals: 0,
    getTarget: (t) => t.targetCalories,
    getValue: (n) => n.calories,
  },
  {
    key: 'vitaminDMcg',
    label: 'Vitamina D',
    unit: 'µg',
    mode: 'min',
    decimals: 1,
    getTarget: (t) => t.minVitaminDMcg,
    getValue: (n) => n.vitaminDMcg,
  },
  {
    key: 'proteinG',
    label: 'Proteínas',
    unit: 'g',
    mode: 'min',
    decimals: 1,
    getTarget: (t) => t.minProteinG,
    getValue: (n) => n.proteinG,
  },
  {
    key: 'sodiumMg',
    label: 'Sodio',
    unit: 'mg',
    mode: 'max',
    decimals: 0,
    getTarget: (t) => t.maxSodiumMg,
    getValue: (n) => n.sodiumMg,
  },
];

const CHART_HEIGHT = 152;

interface WeeklyBarChartProps {
  days: WeeklyDaySummary[];
  targets: DailyTargets;
}

type BarStatus = 'empty' | 'good' | 'close' | 'bad';

function evaluateStatus(
  value: number,
  target: number,
  mode: 'max' | 'min',
  mealCount: number
): BarStatus {
  if (mealCount === 0) return 'empty';
  if (mode === 'min' && target <= 0) return 'good';
  if (mode === 'max') {
    if (value <= target * 0.85) return 'good';
    if (value <= target) return 'close';
    return 'bad';
  }
  if (value >= target) return 'good';
  if (value >= target * 0.7) return 'close';
  return 'bad';
}

function getStatusColors(
  status: BarStatus,
  palette: AppPalette
): { bar: string; badgeBg: string; badgeFg: string; label: string } {
  switch (status) {
    case 'good':
      return {
        bar: palette.green,
        badgeBg: palette.greenSoft,
        badgeFg: palette.green,
        label: 'En objetivo',
      };
    case 'close':
      return {
        bar: palette.amber,
        badgeBg: palette.amberSoft,
        badgeFg: palette.amber,
        label: 'Cerca de meta',
      };
    case 'bad':
      return {
        bar: palette.red,
        badgeBg: palette.redSoft,
        badgeFg: palette.red,
        label: 'Fuera de meta',
      };
    case 'empty':
    default:
      return {
        bar: palette.border,
        badgeBg: palette.surfaceElevated,
        badgeFg: palette.textMuted,
        label: 'Sin registros',
      };
  }
}

function formatMetricValue(value: number, decimals: number): string {
  if (decimals === 0 || Number.isInteger(value)) {
    return String(Math.round(value));
  }
  return value.toFixed(decimals);
}

function formatDayDetailDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function WeeklyBarChart({ days, targets }: WeeklyBarChartProps) {
  const { palette } = useAppTheme();
  const [selectedMetricKey, setSelectedMetricKey] = useState<MetricKey>('saturatedFatG');
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const metric = useMemo(
    () => METRICS.find((m) => m.key === selectedMetricKey) ?? METRICS[0],
    [selectedMetricKey]
  );

  // Cuando cambia el rango de días, selecciona por defecto el último día con comidas
  useEffect(() => {
    if (days.length === 0) {
      setSelectedDayKey(null);
      return;
    }
    const stillExists = selectedDayKey && days.some((d) => d.dateKey === selectedDayKey);
    if (!stillExists) {
      const lastLogged = [...days].reverse().find((d) => d.mealCount > 0);
      setSelectedDayKey(lastLogged ? lastLogged.dateKey : days[days.length - 1].dateKey);
    }
  }, [days, selectedDayKey]);

  const targetValue = metric.getTarget(targets);

  const values = useMemo(
    () => days.map((day) => metric.getValue(day.totals)),
    [days, metric]
  );

  const chartMax = useMemo(() => {
    const maxData = values.reduce((acc, v) => Math.max(acc, v), 0);
    const base = Math.max(maxData, targetValue, 1);
    return base * 1.15;
  }, [values, targetValue]);

  const targetLineBottom = Math.min(
    CHART_HEIGHT - 2,
    Math.max(0, Math.round((targetValue / chartMax) * CHART_HEIGHT))
  );

  const selectedDay = useMemo(
    () => days.find((d) => d.dateKey === selectedDayKey) ?? null,
    [days, selectedDayKey]
  );

  const selectedValue = selectedDay ? metric.getValue(selectedDay.totals) : 0;
  const selectedStatus = selectedDay
    ? evaluateStatus(selectedValue, targetValue, metric.mode, selectedDay.mealCount)
    : 'empty';
  const selectedColors = getStatusColors(selectedStatus, palette);
  const targetPrefix = metric.mode === 'max' ? '≤' : '≥';

  return (
    <View>
      {/* Chips selectores de métrica */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}>
        {METRICS.map((item) => {
          const active = item.key === metric.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setSelectedMetricKey(item.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.primary : palette.surfaceElevated,
                  borderColor: active ? palette.primary : palette.border,
                },
              ]}>
              <Text
                style={[
                  styles.chipText,
                  { color: active ? palette.primaryText : palette.textSecondary },
                ]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Cabecera de referencia de objetivo */}
      <View style={styles.metaRow}>
        <Text style={[styles.metaLabel, { color: palette.textSecondary }]}>
          Objetivo diario:{' '}
          <Text style={{ color: palette.text, fontWeight: '700' }}>
            {targetPrefix} {formatMetricValue(targetValue, metric.decimals)} {metric.unit}
          </Text>
        </Text>
        <Text style={[styles.metaHint, { color: palette.textMuted }]}>
          Toca una barra para ver el detalle
        </Text>
      </View>

      {/* Área del gráfico */}
      <View style={styles.chartWrapper}>
        <View style={[styles.plotArea, { height: CHART_HEIGHT, borderBottomColor: palette.border }]}>
          {/* Línea discontinua de objetivo */}
          {targetValue > 0 && (
            <View
              pointerEvents="none"
              style={[
                styles.targetLineWrap,
                {
                  bottom: targetLineBottom,
                },
              ]}>
              <View style={[styles.targetLine, { borderTopColor: palette.primary }]} />
              <View style={[styles.targetPill, { backgroundColor: palette.primarySoft }]}>
                <Text style={[styles.targetPillText, { color: palette.primary }]}>
                  {targetPrefix}
                  {formatMetricValue(targetValue, metric.decimals)}
                </Text>
              </View>
            </View>
          )}

          {/* 7 barras verticales */}
          <View style={styles.barsRow}>
            {days.map((day, idx) => {
              const val = values[idx] ?? 0;
              const status = evaluateStatus(val, targetValue, metric.mode, day.mealCount);
              const colors = getStatusColors(status, palette);
              const isSelected = day.dateKey === selectedDayKey;
              const rawHeight =
                day.mealCount === 0
                  ? 5
                  : Math.max(8, Math.round((val / chartMax) * CHART_HEIGHT));
              const clampedHeight = Math.min(CHART_HEIGHT - 2, rawHeight);

              return (
                <Pressable
                  key={day.dateKey}
                  onPress={() => setSelectedDayKey(day.dateKey)}
                  accessibilityRole="button"
                  accessibilityLabel={`${day.shortDayLabel}: ${formatMetricValue(val, metric.decimals)} ${metric.unit}`}
                  style={styles.barColumn}>
                  <View style={styles.barSlot}>
                    <View
                      style={[
                        styles.bar,
                        {
                          height: clampedHeight,
                          backgroundColor: colors.bar,
                          opacity: isSelected ? 1 : 0.82,
                          borderWidth: isSelected ? 2 : 0,
                          borderColor: isSelected ? palette.text : 'transparent',
                        },
                      ]}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Etiquetas de días debajo */}
        <View style={styles.labelsRow}>
          {days.map((day) => {
            const isSelected = day.dateKey === selectedDayKey;
            return (
              <Pressable
                key={day.dateKey}
                onPress={() => setSelectedDayKey(day.dateKey)}
                style={styles.dayLabelWrap}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.dayLabel,
                    {
                      color: isSelected ? palette.primary : palette.textSecondary,
                      fontWeight: isSelected ? '800' : '600',
                    },
                  ]}>
                  {day.shortDayLabel}
                </Text>
                <View
                  style={[
                    styles.selectedDot,
                    { backgroundColor: isSelected ? palette.primary : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Panel de inspección del día seleccionado */}
      {selectedDay && (
        <View
          style={[
            styles.inspector,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
            },
          ]}>
          <View style={styles.inspectorLeft}>
            <Text style={[styles.inspectorDate, { color: palette.text }]}>
              {formatDayDetailDate(selectedDay.dateKey)}
            </Text>
            <Text style={[styles.inspectorSub, { color: palette.textSecondary }]}>
              {selectedDay.mealCount === 0
                ? 'Sin comidas registradas'
                : `${selectedDay.mealCount} ${
                    selectedDay.mealCount === 1 ? 'comida registrada' : 'comidas registradas'
                  }`}
            </Text>
          </View>
          <View style={styles.inspectorRight}>
            <Text style={[styles.inspectorValue, { color: palette.text }]}>
              {selectedDay.mealCount === 0
                ? '—'
                : `${formatMetricValue(selectedValue, metric.decimals)} ${metric.unit}`}
            </Text>
            <View style={[styles.statusBadge, { backgroundColor: selectedColors.badgeBg }]}>
              <Text style={[styles.statusBadgeText, { color: selectedColors.badgeFg }]}>
                {selectedColors.label}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Leyenda */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.green }]} />
          <Text style={[styles.legendText, { color: palette.textMuted }]}>En objetivo</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.amber }]} />
          <Text style={[styles.legendText, { color: palette.textMuted }]}>Cerca</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.red }]} />
          <Text style={[styles.legendText, { color: palette.textMuted }]}>
            {metric.mode === 'max' ? 'Superado' : 'Bajo'}
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.border }]} />
          <Text style={[styles.legendText, { color: palette.textMuted }]}>Sin datos</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chipsRow: {
    gap: 8,
    paddingBottom: 12,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  metaLabel: {
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  metaHint: {
    fontSize: 11.5,
  },
  chartWrapper: {
    marginBottom: 12,
  },
  plotArea: {
    position: 'relative',
    justifyContent: 'flex-end',
    borderBottomWidth: 1,
    paddingHorizontal: 4,
  },
  targetLineWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 2,
  },
  targetLine: {
    flex: 1,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    opacity: 0.7,
  },
  targetPill: {
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginLeft: 4,
  },
  targetPillText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: '100%',
    gap: 6,
    paddingRight: 28,
  },
  barColumn: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barSlot: {
    width: '100%',
    maxWidth: 30,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  labelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingRight: 32,
    marginTop: 7,
    gap: 6,
  },
  dayLabelWrap: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  dayLabel: {
    fontSize: 11.5,
    textTransform: 'capitalize',
  },
  selectedDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  inspector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    gap: 10,
  },
  inspectorLeft: {
    flex: 1,
  },
  inspectorDate: {
    fontSize: 13.5,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  inspectorSub: {
    fontSize: 12,
    marginTop: 2,
  },
  inspectorRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  inspectorValue: {
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  legendText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
});
