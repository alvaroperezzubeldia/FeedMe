import React, { useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BiomarkerSeries, buildLabEvolutionSeries } from '@/src/domain/labEvolution';
import { useAppTheme } from '@/src/theme/colors';
import { BiologicalSex, LabReport } from '@/src/types/models';

interface LabEvolutionChartProps {
  reports: LabReport[];
  sex?: BiologicalSex | null;
}

const CHART_HEIGHT = 176;
const PAD_TOP = 26;
const PAD_BOTTOM = 30;
const PAD_LEFT = 22;
const PAD_RIGHT = 22;

export function LabEvolutionChart({ reports, sex }: LabEvolutionChartProps) {
  const { palette } = useAppTheme();
  const seriesList = useMemo(() => buildLabEvolutionSeries(reports, sex), [reports, sex]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedPointIdx, setSelectedPointIdx] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState(0);

  const activeSeries: BiomarkerSeries | null = useMemo(() => {
    if (seriesList.length === 0) return null;
    if (selectedKey) {
      const found = seriesList.find((s) => s.key === selectedKey);
      if (found) return found;
    }
    return seriesList[0];
  }, [seriesList, selectedKey]);

  useEffect(() => {
    setSelectedPointIdx(null);
  }, [activeSeries?.key, reports.length]);

  if (!activeSeries) return null;

  const statusColor = (status: 'optimal' | 'borderline' | 'high') =>
    status === 'optimal' ? palette.green : status === 'borderline' ? palette.amber : palette.red;

  const statusBg = (status: 'optimal' | 'borderline' | 'high') =>
    status === 'optimal'
      ? palette.greenSoft
      : status === 'borderline'
      ? palette.amberSoft
      : palette.redSoft;

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== chartWidth) {
      setChartWidth(w);
    }
  };

  // Escala Y incluyendo la línea de referencia clínica si existe
  const rawValues = activeSeries.points.map((p) => p.value);
  if (activeSeries.referenceLine) {
    rawValues.push(activeSeries.referenceLine.value);
  }
  const minRaw = Math.min(...rawValues);
  const maxRaw = Math.max(...rawValues);
  const span = maxRaw - minRaw;
  const paddingY = span > 0 ? span * 0.18 : Math.max(Math.abs(maxRaw) * 0.15, 5);
  const yMin = Math.max(0, minRaw - paddingY);
  const yMax = maxRaw + paddingY;
  const yRange = Math.max(yMax - yMin, 1);

  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const plotWidth = Math.max(chartWidth - PAD_LEFT - PAD_RIGHT, 1);

  const getY = (val: number) => PAD_TOP + (1 - (val - yMin) / yRange) * plotHeight;
  const getX = (idx: number, total: number) => {
    if (total <= 1) return PAD_LEFT + plotWidth / 2;
    return PAD_LEFT + (idx / (total - 1)) * plotWidth;
  };

  const coords = activeSeries.points.map((p, idx) => ({
    ...p,
    x: getX(idx, activeSeries.points.length),
    y: getY(p.value),
  }));

  const refY = activeSeries.referenceLine ? getY(activeSeries.referenceLine.value) : null;

  const inspectedIdx =
    selectedPointIdx !== null && selectedPointIdx < coords.length
      ? selectedPointIdx
      : coords.length - 1;
  const inspectedPoint = coords[inspectedIdx];

  const delta = activeSeries.delta;
  const deltaBadgeStyle =
    delta?.improved === true
      ? { bg: palette.greenSoft, fg: palette.green }
      : delta?.improved === false
      ? { bg: palette.redSoft, fg: palette.red }
      : { bg: palette.surfaceElevated, fg: palette.textSecondary };

  const formatDeltaText = () => {
    if (!delta) return null;
    if (delta.diff === 0) return 'Sin cambios';
    const arrow = delta.diff > 0 ? '↑' : '↓';
    const sign = delta.diff > 0 ? '+' : '';
    const pct = delta.percent !== null ? ` (${sign}${delta.percent}%)` : '';
    return `${arrow} ${sign}${delta.diff} ${activeSeries.unit}${pct}`;
  };

  return (
    <View>
      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        Evolución de parámetros clave
      </Text>
      <Text style={[styles.helperText, { color: palette.textSecondary }]}>
        Sube analíticas de años anteriores (con su fecha) para comparar tu evolución. Tus límites
        diarios se ajustan siempre a tu analítica más reciente.
      </Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}>
        {seriesList.map((s) => {
          const active = s.key === activeSeries.key;
          return (
            <Pressable
              key={s.key}
              onPress={() => setSelectedKey(s.key)}
              style={[
                styles.chip,
                {
                  borderColor: active ? palette.primary : palette.border,
                  backgroundColor: active ? palette.primarySoft : palette.surfaceElevated,
                },
              ]}>
              <View style={[styles.statusDot, { backgroundColor: statusColor(s.latestStatus) }]} />
              <Text
                style={[
                  styles.chipText,
                  { color: active ? palette.primary : palette.textSecondary },
                ]}>
                {s.label}
              </Text>
              {s.points.length >= 2 && (
                <Text style={[styles.chipCount, { color: palette.textMuted }]}>
                  ({s.points.length})
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[styles.summaryRow, { backgroundColor: palette.surfaceElevated }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.metricName, { color: palette.textSecondary }]}>
            {activeSeries.label} · {inspectedPoint.date}
          </Text>
          <View style={styles.valueRow}>
            <Text style={[styles.metricValue, { color: palette.text }]}>
              {inspectedPoint.value}
            </Text>
            {!!activeSeries.unit && (
              <Text style={[styles.metricUnit, { color: palette.textSecondary }]}>
                {activeSeries.unit}
              </Text>
            )}
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: statusBg(inspectedPoint.status) },
              ]}>
              <Text
                style={[
                  styles.statusBadgeText,
                  { color: statusColor(inspectedPoint.status) },
                ]}>
                {inspectedPoint.status === 'optimal'
                  ? 'Óptimo'
                  : inspectedPoint.status === 'borderline'
                  ? 'Límite'
                  : 'Alterado'}
              </Text>
            </View>
          </View>
        </View>

        {delta && (
          <View style={[styles.deltaBadge, { backgroundColor: deltaBadgeStyle.bg }]}>
            <Text style={[styles.deltaText, { color: deltaBadgeStyle.fg }]}>
              {formatDeltaText()}
            </Text>
            <Text style={[styles.deltaSub, { color: deltaBadgeStyle.fg }]}>vs anterior</Text>
          </View>
        )}
      </View>

      <View
        onLayout={handleLayout}
        style={[
          styles.chartBox,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
        ]}>
        {chartWidth > 0 && (
          <>
            {/* Línea de referencia clínica */}
            {refY !== null && activeSeries.referenceLine && (
              <View
                pointerEvents="none"
                style={[
                  styles.refLineRow,
                  { top: Math.max(PAD_TOP - 8, Math.min(CHART_HEIGHT - PAD_BOTTOM - 2, refY)) },
                ]}>
                <View style={[styles.refLine, { borderColor: palette.green }]} />
                <Text
                  style={[
                    styles.refLabel,
                    { color: palette.green, backgroundColor: palette.surfaceElevated },
                  ]}>
                  {activeSeries.referenceLine.label}
                </Text>
              </View>
            )}

            {/* Segmentos conectores entre puntos */}
            {coords.map((pt, idx) => {
              if (idx === 0) return null;
              const prev = coords[idx - 1];
              const dx = pt.x - prev.x;
              const dy = pt.y - prev.y;
              const length = Math.hypot(dx, dy);
              const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
              const midX = (prev.x + pt.x) / 2;
              const midY = (prev.y + pt.y) / 2;
              return (
                <View
                  key={`seg-${prev.reportId}-${pt.reportId}`}
                  pointerEvents="none"
                  style={[
                    styles.segment,
                    {
                      width: length,
                      left: midX - length / 2,
                      top: midY - 1.25,
                      backgroundColor: palette.primary,
                      transform: [{ rotate: `${angle}deg` }],
                    },
                  ]}
                />
              );
            })}

            {/* Puntos interactivos + etiquetas */}
            {coords.map((pt, idx) => {
              const isSelected = idx === inspectedIdx;
              const dotColor = statusColor(pt.status);
              return (
                <React.Fragment key={`pt-${pt.reportId}-${idx}`}>
                  <Text
                    pointerEvents="none"
                    style={[
                      styles.pointValLabel,
                      {
                        left: Math.max(4, Math.min(chartWidth - 48, pt.x - 22)),
                        top: Math.max(4, pt.y - 21),
                        color: isSelected ? palette.text : palette.textSecondary,
                        fontWeight: isSelected ? '800' : '600',
                      },
                    ]}>
                    {pt.value}
                  </Text>

                  <Pressable
                    onPress={() => setSelectedPointIdx(idx)}
                    hitSlop={12}
                    style={[
                      styles.pointTouch,
                      {
                        left: pt.x - (isSelected ? 8 : 6),
                        top: pt.y - (isSelected ? 8 : 6),
                        width: isSelected ? 16 : 12,
                        height: isSelected ? 16 : 12,
                        borderRadius: isSelected ? 8 : 6,
                        backgroundColor: dotColor,
                        borderColor: palette.surface,
                        borderWidth: isSelected ? 3 : 2,
                      },
                    ]}
                  />

                  <Text
                    pointerEvents="none"
                    numberOfLines={1}
                    style={[
                      styles.pointDateLabel,
                      {
                        left: Math.max(2, Math.min(chartWidth - 52, pt.x - 25)),
                        top: CHART_HEIGHT - PAD_BOTTOM + 8,
                        color: isSelected ? palette.primary : palette.textMuted,
                        fontWeight: isSelected ? '700' : '500',
                      },
                    ]}>
                    {pt.shortLabel}
                  </Text>
                </React.Fragment>
              );
            })}
          </>
        )}
      </View>

      {activeSeries.points.length < 2 && (
        <Text style={[styles.singlePointHint, { color: palette.textMuted }]}>
          Solo hay 1 medición de {activeSeries.label}. Sube una analítica de otro año para ver la
          tendencia.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  helperText: { fontSize: 12.5, lineHeight: 18, marginBottom: 12 },
  chipRow: { gap: 8, paddingBottom: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  chipText: { fontSize: 12.5, fontWeight: '700' },
  chipCount: { fontSize: 11.5, fontWeight: '600' },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  metricName: { fontSize: 12, fontWeight: '600', marginBottom: 2 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5, flexWrap: 'wrap' },
  metricValue: { fontSize: 21, fontWeight: '800' },
  metricUnit: { fontSize: 12.5, fontWeight: '600' },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 4,
  },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  deltaBadge: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'flex-end',
  },
  deltaText: { fontSize: 12, fontWeight: '800' },
  deltaSub: { fontSize: 10.5, fontWeight: '600', opacity: 0.85 },
  chartBox: {
    height: CHART_HEIGHT,
    borderRadius: 12,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  refLineRow: {
    position: 'absolute',
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  refLine: {
    flex: 1,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    opacity: 0.65,
  },
  refLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    paddingHorizontal: 5,
    marginLeft: 4,
    borderRadius: 4,
  },
  segment: {
    position: 'absolute',
    height: 2.5,
    borderRadius: 2,
    opacity: 0.8,
  },
  pointTouch: {
    position: 'absolute',
  },
  pointValLabel: {
    position: 'absolute',
    width: 44,
    textAlign: 'center',
    fontSize: 11,
  },
  pointDateLabel: {
    position: 'absolute',
    width: 50,
    textAlign: 'center',
    fontSize: 10.5,
  },
  singlePointHint: {
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
});
