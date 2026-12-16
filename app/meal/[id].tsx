import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Card } from '@/src/components/Card';
import { VerdictBadge } from '@/src/components/VerdictBadge';
import { useFeedMe } from '@/src/context/FeedMeContext';
import { getMealById } from '@/src/db/repository';
import { formatTimeSpanish, toDateKey } from '@/src/domain/dates';
import { evaluateMealImpact } from '@/src/domain/nutritionScoring';
import { useAppTheme } from '@/src/theme/colors';
import { MealLog, TrafficLight } from '@/src/types/models';

export default function MealDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useAppTheme();
  const { addMeal, removeMeal, saveProduct, setSelectedDate, targets, todayTotals } = useFeedMe();

  const [meal, setMeal] = useState<MealLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [repeating, setRepeating] = useState(false);
  const [savingToLibrary, setSavingToLibrary] = useState(false);
  const [savedToLibrary, setSavedToLibrary] = useState(false);

  useEffect(() => {
    const numericId = Number(id);
    if (!Number.isFinite(numericId)) {
      setLoading(false);
      return;
    }
    getMealById(numericId)
      .then(setMeal)
      .finally(() => setLoading(false));
  }, [id]);

  const handleRepeatToday = async () => {
    if (!meal || repeating) return;
    setRepeating(true);
    try {
      const todayKey = toDateKey();
      const impact = evaluateMealImpact(meal.nutrients, targets, todayTotals);
      const order: Record<TrafficLight, number> = { green: 0, amber: 1, red: 2 };
      const evaluatedVerdict: TrafficLight =
        order[impact.verdict] > order[meal.verdict] ? impact.verdict : meal.verdict;
      const nonLimitWarnings = meal.warnings.filter(
        (w) => !w.includes('límite diario') && !w.includes('del límite')
      );
      const warnings = [...nonLimitWarnings, ...impact.flags].filter(
        (v, idx, arr) => arr.indexOf(v) === idx
      );

      await addMeal({
        loggedAt: new Date().toISOString(),
        dateKey: todayKey,
        kind: meal.kind,
        name: meal.name,
        brand: meal.brand,
        imageUri: meal.imageUri,
        servingDescription: meal.servingDescription,
        servingMultiplier: meal.servingMultiplier,
        consumedGrams: meal.consumedGrams,
        nutrients: meal.nutrients,
        verdict: evaluatedVerdict,
        verdictReason: meal.verdictReason,
        recommendation: meal.recommendation,
        ingredients: meal.ingredients,
        warnings,
      });
      setSelectedDate(todayKey);
      Alert.alert('Añadido a Hoy', `"${meal.name}" se ha incorporado al día de hoy.`, [
        { text: 'Ver Hoy', onPress: () => router.replace('/(tabs)') },
      ]);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo repetir la comida.');
    } finally {
      setRepeating(false);
    }
  };

  const handleBookmark = async () => {
    if (!meal || savingToLibrary || savedToLibrary) return;
    setSavingToLibrary(true);
    try {
      const multiplier =
        Number.isFinite(meal.servingMultiplier) && meal.servingMultiplier > 0
          ? meal.servingMultiplier
          : 1;
      const servingGrams =
        meal.consumedGrams !== null
          ? Math.round(meal.consumedGrams * multiplier * 10) / 10
          : null;

      await saveProduct({
        name: meal.name,
        brand: meal.brand,
        kind: meal.kind,
        servingDescription: meal.servingDescription,
        servingGrams,
        nutrientsPerServing: meal.nutrients,
        nutrientsPer100g: null,
        verdict: meal.verdict,
        verdictReason: meal.verdictReason,
        cholesterolEffect: 'unknown',
        cholesterolNote: '',
        recommendation: meal.recommendation,
        imageUri: meal.imageUri,
      });
      setSavedToLibrary(true);
      Alert.alert(
        'Guardado en Mis productos',
        `"${meal.name}" ya está disponible en Escanear → Guardados.`
      );
    } catch (e) {
      Alert.alert(
        'Error',
        e instanceof Error ? e.message : 'No se pudo guardar en Mis productos.'
      );
    } finally {
      setSavingToLibrary(false);
    }
  };

  const handleDelete = () => {
    if (!meal) return;
    Alert.alert('Eliminar comida', `¿Eliminar "${meal.name}" del diario?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await removeMeal(meal.id);
          router.back();
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  if (!meal) {
    return (
      <View style={[styles.center, { backgroundColor: palette.background }]}>
        <Text style={{ color: palette.textSecondary }}>Comida no encontrada.</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}>
      {meal.imageUri && (
        <Card style={{ padding: 10 }}>
          <Image source={{ uri: meal.imageUri }} style={styles.image} resizeMode="cover" />
        </Card>
      )}

      <Card>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.text }]}>{meal.name}</Text>
            <Text style={[styles.meta, { color: palette.textMuted }]}>
              {meal.dateKey} · {formatTimeSpanish(meal.loggedAt)} ·{' '}
              {meal.kind === 'label'
                ? 'Etiqueta nutricional'
                : meal.kind === 'text'
                ? 'Descripción escrita'
                : 'Plato elaborado'}
            </Text>
            <Text style={[styles.meta, { color: palette.textSecondary }]}>
              Ración: {meal.servingDescription}
            </Text>
          </View>
          <VerdictBadge verdict={meal.verdict} />
        </View>

        <Text style={[styles.reason, { color: palette.text }]}>{meal.verdictReason}</Text>

        <View style={[styles.tipBox, { backgroundColor: palette.primarySoft }]}>
          <Ionicons name="bulb-outline" size={18} color={palette.primary} />
          <Text style={[styles.tipText, { color: palette.primary }]}>{meal.recommendation}</Text>
        </View>

        <View style={styles.grid}>
          {[
            ['Grasas saturadas', `${meal.nutrients.saturatedFatG} g`],
            ['Azúc. añadidos', `${meal.nutrients.addedSugarG ?? 0} g`],
            ['Azúc. naturales', `${meal.nutrients.naturalSugarG ?? 0} g`],
            ['Fibra', `${meal.nutrients.fiberG} g`],
            ['Vitamina D', `${meal.nutrients.vitaminDMcg} µg`],
            ['Calorías', `${meal.nutrients.calories} kcal`],
            ['Grasas totales', `${meal.nutrients.totalFatG} g`],
            ['Colesterol', `${meal.nutrients.cholesterolMg} mg`],
            ['Proteínas', `${meal.nutrients.proteinG} g`],
          ].map(([label, value]) => (
            <View
              key={label}
              style={[styles.cell, { backgroundColor: palette.surfaceElevated }]}>
              <Text style={[styles.cellLabel, { color: palette.textMuted }]}>{label}</Text>
              <Text style={[styles.cellVal, { color: palette.text }]}>{value}</Text>
            </View>
          ))}
        </View>

        {meal.warnings.length > 0 && (
          <View style={[styles.warningBox, { backgroundColor: palette.amberSoft }]}>
            {meal.warnings.map((w, i) => (
              <Text key={i} style={[styles.warningText, { color: palette.amber }]}>
                • {w}
              </Text>
            ))}
          </View>
        )}

        {meal.ingredients.length > 0 && (
          <View style={{ marginTop: 12 }}>
            <Text style={[styles.subTitle, { color: palette.text }]}>Ingredientes</Text>
            <Text style={[styles.ingredients, { color: palette.textSecondary }]}>
              {meal.ingredients.join(', ')}
            </Text>
          </View>
        )}

        <View style={styles.actionsBlock}>
          <Pressable
            onPress={handleRepeatToday}
            disabled={repeating}
            style={[styles.repeatBtn, { backgroundColor: palette.primary }]}>
            {repeating ? (
              <ActivityIndicator size="small" color={palette.primaryText} />
            ) : (
              <>
                <Ionicons name="repeat" size={18} color={palette.primaryText} />
                <Text style={[styles.repeatText, { color: palette.primaryText }]}>
                  Repetir hoy
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={handleBookmark}
            disabled={savingToLibrary || savedToLibrary}
            style={[
              styles.bookmarkBtn,
              {
                borderColor: savedToLibrary ? palette.green : palette.border,
                backgroundColor: savedToLibrary ? palette.greenSoft : palette.surfaceElevated,
              },
            ]}>
            {savingToLibrary ? (
              <ActivityIndicator size="small" color={palette.primary} />
            ) : (
              <>
                <Ionicons
                  name={savedToLibrary ? 'bookmark' : 'bookmark-outline'}
                  size={17}
                  color={savedToLibrary ? palette.green : palette.primary}
                />
                <Text
                  style={[
                    styles.bookmarkText,
                    { color: savedToLibrary ? palette.green : palette.primary },
                  ]}>
                  {savedToLibrary ? 'Guardado en Mis productos' : 'Guardar en Mis productos'}
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={handleDelete}
            style={[styles.deleteBtn, { borderColor: palette.red }]}>
            <Ionicons name="trash-outline" size={18} color={palette.red} />
            <Text style={[styles.deleteText, { color: palette.red }]}>Eliminar registro</Text>
          </Pressable>
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: 220, borderRadius: 12 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  title: { fontSize: 20, fontWeight: '800' },
  meta: { fontSize: 12.5, marginTop: 2 },
  reason: { fontSize: 14, lineHeight: 20, marginBottom: 12 },
  tipBox: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  tipText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  cell: {
    width: '31%',
    borderRadius: 10,
    padding: 10,
  },
  cellLabel: { fontSize: 11 },
  cellVal: { fontSize: 14.5, fontWeight: '800', marginTop: 2 },
  warningBox: { borderRadius: 12, padding: 12, gap: 4 },
  warningText: { fontSize: 12.5, fontWeight: '600' },
  subTitle: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  ingredients: { fontSize: 13, lineHeight: 19 },
  actionsBlock: {
    marginTop: 18,
    gap: 10,
  },
  repeatBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  repeatText: { fontSize: 15, fontWeight: '700' },
  bookmarkBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  bookmarkText: { fontSize: 13.5, fontWeight: '700' },
  deleteBtn: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteText: { fontSize: 14, fontWeight: '700' },
});
