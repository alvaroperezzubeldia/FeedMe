import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Card } from '@/src/components/Card';
import { WeeklyBarChart } from '@/src/components/WeeklyBarChart';
import { useFeedMe } from '@/src/context/FeedMeContext';
import { listMealsByDateRange } from '@/src/db/repository';
import { shiftDateKey, toDateKey } from '@/src/domain/dates';
import { computeWeeklySummary, WeeklySummary } from '@/src/domain/weeklySummary';
import { useAppTheme } from '@/src/theme/colors';
import { MealLog } from '@/src/types/models';

function formatShortSpanishDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  });
}

function formatNumber(value: number, decimals = 1): string {
  if (decimals === 0 || Number.isInteger(value)) {
    return String(Math.round(value));
  }
  return value.toFixed(decimals);
}

export default function WeeklySummaryScreen() {
  const { palette } = useAppTheme();
  const { ready, targets, todayTotals, mealsForSelectedDate } = useFeedMe();

  const [today, setToday] = useState<string>(() => toDateKey());
  const [endDateKey, setEndDateKey] = useState<string>(() => toDateKey());
  const [meals, setMeals] = useState<MealLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const startDateKey = useMemo(() => shiftDateKey(endDateKey, -6), [endDateKey]);
  const isCurrentWeek = endDateKey >= today;

  const loadRange = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const rows = await listMealsByDateRange(startDateKey, endDateKey);
      if (reqId === requestIdRef.current) {
        setMeals(rows);
      }
    } catch (e) {
      if (reqId === requestIdRef.current) {
        setLoadError(
          e instanceof Error ? e.message : 'No se pudieron cargar las comidas de esta semana.'
        );
      }
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [startDateKey, endDateKey]);

  useEffect(() => {
    if (!ready) return;
    void loadRange();
  }, [ready, loadRange, todayTotals, mealsForSelectedDate]);

  useFocusEffect(
    useCallback(() => {
      const currentToday = toDateKey();
      if (currentToday !== today) {
        setToday(currentToday);
        if (endDateKey >= today) {
          setEndDateKey(currentToday);
          return;
        }
      }
      if (!ready) return;
      void loadRange();
    }, [ready, loadRange, today, endDateKey])
  );

  const summary: WeeklySummary = useMemo(
    () => computeWeeklySummary({ endDateKey, meals, targets }),
    [endDateKey, meals, targets]
  );

  const handlePrevWeek = () => {
    setEndDateKey((prev) => shiftDateKey(prev, -7));
  };

  const handleNextWeek = () => {
    if (isCurrentWeek) return;
    setEndDateKey((prev) => {
      const next = shiftDateKey(prev, 7);
      return next > today ? today : next;
    });
  };

  const rangeLabel = `${formatShortSpanishDate(startDateKey)} – ${formatShortSpanishDate(endDateKey)}`;

  const satFatAvgColor =
    summary.averages.saturatedFatG > targets.maxSaturatedFatG
      ? palette.red
      : summary.averages.saturatedFatG > targets.maxSaturatedFatG * 0.85
      ? palette.amber
      : palette.green;

  const sugarAvgColor =
    summary.averages.addedSugarG > targets.maxSugarG
      ? palette.red
      : summary.averages.addedSugarG > targets.maxSugarG * 0.85
      ? palette.amber
      : palette.green;

  const fiberAvgColor =
    summary.averages.fiberG >= targets.minFiberG
      ? palette.green
      : summary.averages.fiberG >= targets.minFiberG * 0.7
      ? palette.amber
      : palette.red;

  const loggedDenom = Math.max(summary.loggedDaysCount, 1);

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}>
      {/* Selector de semana */}
      <View style={styles.weekBar}>
        <Pressable
          onPress={handlePrevWeek}
          accessibilityRole="button"
          accessibilityLabel="Semana anterior"
          style={[
            styles.weekArrow,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}>
          <Ionicons name="chevron-back" size={20} color={palette.text} />
        </Pressable>

        <View style={styles.weekLabelWrap}>
          <Text style={[styles.weekTitle, { color: palette.text }]}>{rangeLabel}</Text>
          <Text style={[styles.weekSub, { color: palette.textMuted }]}>
            {isCurrentWeek ? 'Últimos 7 días' : `${startDateKey} · ${endDateKey}`}
          </Text>
        </View>

        <Pressable
          disabled={isCurrentWeek}
          onPress={handleNextWeek}
          accessibilityRole="button"
          accessibilityLabel="Semana siguiente"
          style={[
            styles.weekArrow,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              opacity: isCurrentWeek ? 0.4 : 1,
            },
          ]}>
          <Ionicons name="chevron-forward" size={20} color={palette.text} />
        </Pressable>
      </View>

      {loadError && (
        <Card style={{ backgroundColor: palette.redSoft, borderColor: palette.red }}>
          <Text style={[styles.errorText, { color: palette.red }]}>{loadError}</Text>
          <Pressable
            onPress={() => void loadRange()}
            style={[styles.retryBtn, { backgroundColor: palette.primary }]}>
            <Text style={[styles.retryBtnText, { color: palette.primaryText }]}>Reintentar</Text>
          </Pressable>
        </Card>
      )}

      {loading ? (
        <Card style={styles.centerCard}>
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[styles.loadingText, { color: palette.textSecondary }]}>
            Cargando resumen semanal...
          </Text>
        </Card>
      ) : summary.totalMeals === 0 ? (
        <Card style={styles.emptyCard}>
          <View style={[styles.emptyIconWrap, { backgroundColor: palette.primarySoft }]}>
            <Ionicons name="bar-chart-outline" size={28} color={palette.primary} />
          </View>
          <Text style={[styles.emptyTitle, { color: palette.text }]}>
            Sin comidas en esta semana
          </Text>
          <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
            Registra tus platos o etiquetas para ver tus tendencias de 7 días, medias diarias y
            cumplimiento de tus objetivos clínicos.
          </Text>
          <Pressable
            onPress={() => router.push('/(tabs)/scan')}
            style={[styles.emptyCta, { backgroundColor: palette.primary }]}>
            <Ionicons name="camera-outline" size={18} color={palette.primaryText} />
            <Text style={[styles.emptyCtaText, { color: palette.primaryText }]}>
              Escanear una comida
            </Text>
          </Pressable>
        </Card>
      ) : (
        <>
          {/* Cuadrícula KPI */}
          <Card>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              Resumen de 7 días
            </Text>
            <View style={styles.kpiGrid}>
              <View style={[styles.kpiTile, { backgroundColor: palette.primarySoft }]}>
                <Text style={[styles.kpiValue, { color: palette.primary }]}>
                  {summary.loggedDaysCount}/7
                </Text>
                <Text style={[styles.kpiLabel, { color: palette.green }]}>Días registrados</Text>
                <Text style={[styles.kpiMeta, { color: palette.primary }]}>
                  {summary.totalMeals}{' '}
                  {summary.totalMeals === 1 ? 'comida' : 'comidas'}
                </Text>
              </View>

              <View style={[styles.kpiTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.kpiValue, { color: satFatAvgColor }]}>
                  {formatNumber(summary.averages.saturatedFatG)} g
                </Text>
                <Text style={[styles.kpiLabel, { color: palette.text }]}>
                  Grasas saturadas
                </Text>
                <Text style={[styles.kpiMeta, { color: palette.textMuted }]}>
                  Media · Meta ≤ {targets.maxSaturatedFatG} g
                </Text>
              </View>

              <View style={[styles.kpiTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.kpiValue, { color: sugarAvgColor }]}>
                  {formatNumber(summary.averages.addedSugarG)} g
                </Text>
                <Text style={[styles.kpiLabel, { color: palette.text }]}>
                  Azúcares añadidos
                </Text>
                <Text style={[styles.kpiMeta, { color: palette.textMuted }]}>
                  Media · Meta ≤ {targets.maxSugarG} g
                </Text>
              </View>

              <View style={[styles.kpiTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.kpiValue, { color: fiberAvgColor }]}>
                  {formatNumber(summary.averages.fiberG)} g
                </Text>
                <Text style={[styles.kpiLabel, { color: palette.text }]}>Fibra diaria</Text>
                <Text style={[styles.kpiMeta, { color: palette.textMuted }]}>
                  Media · Meta ≥ {targets.minFiberG} g
                </Text>
              </View>

              <View style={[styles.kpiTile, { backgroundColor: palette.peachSoft }]}>
                <Text style={[styles.kpiValue, { color: palette.peach }]}>
                  {formatNumber(summary.averages.calories, 0)} kcal
                </Text>
                <Text style={[styles.kpiLabel, { color: palette.peach }]}>
                  Calorías diarias
                </Text>
                <Text style={[styles.kpiMeta, { color: palette.textSecondary }]}>
                  Meta ~{targets.targetCalories} kcal
                </Text>
              </View>

              <View style={[styles.kpiTile, { backgroundColor: palette.greenSoft }]}>
                <Text style={[styles.kpiValue, { color: palette.green }]}>
                  {summary.compliance.satFatDaysOk}/{loggedDenom}
                </Text>
                <Text style={[styles.kpiLabel, { color: palette.green }]}>
                  Días en objetivo
                </Text>
                <Text style={[styles.kpiMeta, { color: palette.primary }]}>
                  Grasas sat. bajo límite
                </Text>
              </View>
            </View>

            {/* Desglose rápido de días en objetivo */}
            <View style={[styles.complianceStrip, { borderTopColor: palette.border }]}>
              <View style={[styles.compliancePill, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.compliancePillLabel, { color: palette.textSecondary }]}>
                  Grasas sat.
                </Text>
                <Text style={[styles.compliancePillValue, { color: palette.text }]}>
                  {summary.compliance.satFatDaysOk}/{summary.loggedDaysCount} d
                </Text>
              </View>
              <View style={[styles.compliancePill, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.compliancePillLabel, { color: palette.textSecondary }]}>
                  Azúcares
                </Text>
                <Text style={[styles.compliancePillValue, { color: palette.text }]}>
                  {summary.compliance.sugarDaysOk}/{summary.loggedDaysCount} d
                </Text>
              </View>
              <View style={[styles.compliancePill, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.compliancePillLabel, { color: palette.textSecondary }]}>
                  Fibra
                </Text>
                <Text style={[styles.compliancePillValue, { color: palette.text }]}>
                  {summary.compliance.fiberDaysOk}/{summary.loggedDaysCount} d
                </Text>
              </View>
              <View style={[styles.compliancePill, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.compliancePillLabel, { color: palette.textSecondary }]}>
                  Vit. D
                </Text>
                <Text style={[styles.compliancePillValue, { color: palette.text }]}>
                  {summary.compliance.vitDDaysOk}/{summary.loggedDaysCount} d
                </Text>
              </View>
            </View>
          </Card>

          {/* Gráfico interactivo de 7 días */}
          <Card>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              Evolución diaria
            </Text>
            <WeeklyBarChart days={summary.days} targets={targets} />
          </Card>

          {/* Claves clínicas de la semana */}
          {summary.highlights.length > 0 && (
            <Card>
              <View style={styles.highlightsHeader}>
                <Ionicons name="sparkles-outline" size={18} color={palette.primary} />
                <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 0 }]}>
                  Claves clínicas de la semana
                </Text>
              </View>
              <View style={styles.highlightsList}>
                {summary.highlights.map((item, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.highlightItem,
                      { backgroundColor: palette.surfaceElevated },
                    ]}>
                    <View style={[styles.highlightDot, { backgroundColor: palette.primary }]} />
                    <Text style={[styles.highlightText, { color: palette.text }]}>{item}</Text>
                  </View>
                ))}
              </View>
            </Card>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
  },
  weekBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  weekArrow: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekLabelWrap: {
    alignItems: 'center',
    flex: 1,
    paddingHorizontal: 8,
  },
  weekTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  weekSub: {
    fontSize: 12,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    marginBottom: 12,
  },
  centerCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    gap: 10,
  },
  loadingText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 10,
  },
  retryBtn: {
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  retryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
  },
  emptyCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  emptyCtaText: {
    fontSize: 14,
    fontWeight: '700',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiTile: {
    width: '48%',
    borderRadius: 12,
    padding: 12,
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  kpiLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 3,
  },
  kpiMeta: {
    fontSize: 11.5,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  complianceStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  compliancePill: {
    flex: 1,
    minWidth: '22%',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  compliancePillLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  compliancePillValue: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  highlightsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 12,
  },
  highlightsList: {
    gap: 8,
  },
  highlightItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  highlightDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    marginTop: 6,
  },
  highlightText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
  },
});
