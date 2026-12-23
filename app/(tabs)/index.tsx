import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Card } from '@/src/components/Card';
import { NutrientBar } from '@/src/components/NutrientBar';
import { VerdictBadge } from '@/src/components/VerdictBadge';
import { useFeedMe } from '@/src/context/FeedMeContext';
import {
  formatDateKeySpanish,
  formatTimeSpanish,
  shiftDateKey,
  toDateKey,
} from '@/src/domain/dates';
import { getClinicalFocus } from '@/src/domain/targetsEngine';
import { useAppTheme } from '@/src/theme/colors';

export default function TodayDashboardScreen() {
  const { palette } = useAppTheme();
  const {
    ready,
    selectedDate,
    setSelectedDate,
    userProfile,
    latestLabReport,
    targets,
    mealsForSelectedDate,
    totalsForSelectedDate,
  } = useFeedMe();

  const [showAllNutrients, setShowAllNutrients] = useState(false);
  const focus = useMemo(
    () => getClinicalFocus(latestLabReport, userProfile),
    [latestLabReport, userProfile]
  );

  const isToday = selectedDate === toDateKey();

  if (!ready) {
    return (
      <View style={[styles.center, { backgroundColor: '#FAF8F5', padding: 32 }]}>
        <Image
          source={require('@/assets/images/splash-icon.png')}
          style={{ width: 200, height: 200, marginBottom: 8 }}
          resizeMode="contain"
        />
        <Text style={{ color: '#55635C', fontSize: 15, fontWeight: '600', marginBottom: 24 }}>
          Colesterol, nutrición y vitamina D
        </Text>
        <ActivityIndicator size="small" color="#3F7D63" />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}>
      {/* Selector de fecha */}
      <View style={styles.dateBar}>
        <Pressable
          onPress={() => setSelectedDate(shiftDateKey(selectedDate, -1))}
          style={[styles.dateArrow, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Ionicons name="chevron-back" size={20} color={palette.text} />
        </Pressable>

        <View style={styles.dateLabelWrap}>
          <Text style={[styles.dateTitle, { color: palette.text }]}>
            {formatDateKeySpanish(selectedDate)}
          </Text>
          <Text style={[styles.dateSub, { color: palette.textMuted }]}>{selectedDate}</Text>
        </View>

        <Pressable
          disabled={isToday}
          onPress={() => setSelectedDate(shiftDateKey(selectedDate, 1))}
          style={[
            styles.dateArrow,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              opacity: isToday ? 0.4 : 1,
            },
          ]}>
          <Ionicons name="chevron-forward" size={20} color={palette.text} />
        </Pressable>
      </View>

      {/* Banner de perfil clínico */}
      {latestLabReport ? (
        <Pressable onPress={() => router.push('/(tabs)/labs')}>
          <Card
            style={[
              styles.labBanner,
              { backgroundColor: palette.primarySoft, borderColor: '#CBE6D8' },
            ]}>
            <View style={styles.labBannerRow}>
              <Ionicons name="water" size={20} color={palette.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.labBannerTitle, { color: palette.green }]}>
                  Analítica activa ({latestLabReport.reportDate})
                </Text>
                <Text style={[styles.labBannerSub, { color: palette.primary }]}>
                  {[
                    latestLabReport.ldl !== null ? `LDL ${latestLabReport.ldl} mg/dL` : null,
                    latestLabReport.hdl !== null ? `HDL ${latestLabReport.hdl}` : null,
                    latestLabReport.triglycerides !== null
                      ? `Triglic. ${latestLabReport.triglycerides}`
                      : null,
                    latestLabReport.vitaminD !== null
                      ? `Vit D ${latestLabReport.vitaminD} ng/mL`
                      : null,
                    latestLabReport.glucose !== null ? `Gluc. ${latestLabReport.glucose}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.primary} />
            </View>
          </Card>
        </Pressable>
      ) : (
        <Pressable onPress={() => router.push('/(tabs)/labs')}>
          <Card style={{ backgroundColor: palette.amberSoft, borderColor: '#F6DCA9' }}>
            <View style={styles.labBannerRow}>
              <Ionicons name="document-text-outline" size={22} color={palette.amber} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.labBannerTitle, { color: palette.amber }]}>
                  Añade tu analítica de sangre
                </Text>
                <Text style={[styles.labBannerSub, { color: palette.amber }]}>
                  Sube una foto o PDF para ajustar tus límites de colesterol, azúcares y vitamina D.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.amber} />
            </View>
          </Card>
        </Pressable>
      )}

      {/* Resumen nutricional diario adaptado a tu analítica */}
      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>
          Control diario según tu analítica
        </Text>

        {focus.priorities.length > 0 && (
          <View style={styles.focusWrap}>
            {focus.priorities.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.focusChip,
                  {
                    backgroundColor:
                      item.severity === 'high' ? palette.redSoft : palette.amberSoft,
                  },
                ]}>
                <Text
                  style={[
                    styles.focusChipText,
                    { color: item.severity === 'high' ? palette.red : palette.amber },
                  ]}>
                  {item.label}
                </Text>
              </View>
            ))}
          </View>
        )}

        <NutrientBar
          label="Grasas saturadas"
          current={totalsForSelectedDate.saturatedFatG}
          target={targets.maxSaturatedFatG}
          unit="g"
          mode="max"
          infoText="Presentes en mantequilla, embutidos, quesos curados, carnes grasas y aceite de palma. Son el principal factor de la dieta que eleva el colesterol LDL («malo»)."
        />
        <NutrientBar
          label="Azúcares añadidos / libres"
          current={totalsForSelectedDate.addedSugarG}
          target={targets.maxSugarG}
          unit="g"
          mode="max"
          infoText="Azúcar de mesa, bollería, galletas, refrescos, zumos, miel y salsas. Son los que cuentan contra tu límite estricto (OMS/AHA) porque elevan triglicéridos y glucosa."
        />
        <NutrientBar
          label="Fibra (ayuda a bajar LDL)"
          current={totalsForSelectedDate.fiberG}
          target={targets.minFiberG}
          unit="g"
          mode="min"
          infoText="Sobre todo la fibra soluble (avena, legumbres, manzana, frutos secos). Ayuda activamente a reducir la absorción de colesterol LDL en el intestino."
        />

        {focus.highlightCholesterol && (
          <NutrientBar
            label="Colesterol dietético"
            current={totalsForSelectedDate.cholesterolMg}
            target={targets.maxCholesterolMg}
            unit="mg"
            mode="max"
            infoText="Es el colesterol que contienen directamente los alimentos de origen animal (yema de huevo, marisco, vísceras, lácteos enteros). Influye menos que las grasas saturadas, pero conviene moderarlo si tu LDL está alto."
          />
        )}

        {focus.highlightVitaminD && (
          <NutrientBar
            label="Vitamina D"
            current={totalsForSelectedDate.vitaminDMcg}
            target={targets.minVitaminDMcg}
            unit="µg"
            mode="min"
            tone="lavender"
            infoText="Clave para huesos y defensas. Como está baja en tu analítica, suma microgramos (µg) con pescado azul (salmón, caballa, sardinas), huevos o lácteos enriquecidos."
          />
        )}

        {focus.highlightNaturalSugar && (
          <NutrientBar
            label="Azúcares naturales"
            current={totalsForSelectedDate.naturalSugarG}
            target={45}
            unit="g"
            mode="info"
            tone="blue"
            infoText="Presentes de forma natural en fruta entera, verduras y lácteos sin azúcar. Se muestran como referencia porque tus triglicéridos o glucosa requieren vigilancia."
          />
        )}

        <NutrientBar
          label="Calorías"
          current={totalsForSelectedDate.calories}
          target={targets.targetCalories}
          unit="kcal"
          mode="max"
          tone="peach"
          infoText="Energía total estimada de las comidas registradas hoy, calibrada según tu perfil físico (peso, altura y sexo) si lo has rellenado en Analítica."
        />

        <>
            <Pressable
              onPress={() => setShowAllNutrients((prev) => !prev)}
              style={styles.toggleSecondaryBtn}>
              <Text style={[styles.toggleSecondaryText, { color: palette.primary }]}>
                {showAllNutrients
                  ? 'Ocultar nutrientes secundarios'
                  : 'Ver otros nutrientes (no prioritarios en tu analítica)'}
              </Text>
              <Ionicons
                name={showAllNutrients ? 'chevron-up' : 'chevron-down'}
                size={15}
                color={palette.primary}
              />
            </Pressable>

            {showAllNutrients && (
              <View style={{ marginTop: 8 }}>
                {!focus.highlightCholesterol && (
                  <NutrientBar
                    label="Colesterol dietético"
                    current={totalsForSelectedDate.cholesterolMg}
                    target={targets.maxCholesterolMg}
                    unit="mg"
                    mode="max"
                    infoText="Colesterol contenido directamente en alimentos de origen animal."
                  />
                )}
                {!focus.highlightVitaminD && (
                  <NutrientBar
                    label="Vitamina D"
                    current={totalsForSelectedDate.vitaminDMcg}
                    target={targets.minVitaminDMcg}
                    unit="µg"
                    mode="min"
                    tone="lavender"
                    infoText="Microgramos (µg) de vitamina D estimados hoy (tu nivel en analítica no está marcado como bajo)."
                  />
                )}
                {!focus.highlightNaturalSugar && (
                  <NutrientBar
                    label="Azúcares naturales"
                    current={totalsForSelectedDate.naturalSugarG}
                    target={45}
                    unit="g"
                    mode="info"
                    tone="blue"
                    infoText="Presentes de forma natural en fruta entera, verduras y lácteos sin azúcar. No cuentan contra tu límite estricto de azúcares añadidos."
                  />
                )}
                <NutrientBar
                  label="Proteínas"
                  current={totalsForSelectedDate.proteinG}
                  target={targets.minProteinG}
                  unit="g"
                  mode="min"
                  tone="lavender"
                  infoText="Mínimo diario recomendado (0,8 g/kg de peso corporal). La proteína es clave para mantener masa muscular, saciedad y la reparación tisular. Fuentes: carnes magras, pescado, legumbres, huevos y lácteos."
                />
                <NutrientBar
                  label="Sodio"
                  current={totalsForSelectedDate.sodiumMg}
                  target={targets.maxSodiumMg}
                  unit="mg"
                  mode="max"
                  infoText="El exceso de sodio favorece la hipertensión arterial y empeora el perfil cardiovascular. Límite diario recomendado por la OMS: 2000 mg. Principal fuente: sal añadida, embutidos y alimentos procesados."
                />
              </View>
            )}
          </>

        <Pressable
          onPress={() => router.push('/(tabs)/scan')}
          style={[styles.scanCta, { backgroundColor: palette.primary }]}>
          <Ionicons name="camera" size={20} color={palette.primaryText} />
          <Text style={[styles.scanCtaText, { color: palette.primaryText }]}>
            Escanear plato o etiqueta
          </Text>
        </Pressable>
      </Card>

      {/* Lista de comidas */}
      <View style={styles.listHeader}>
        <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 0 }]}>
          Comidas registradas ({mealsForSelectedDate.length})
        </Text>
      </View>

      {mealsForSelectedDate.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="restaurant-outline" size={32} color={palette.textMuted} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>Sin registros este día</Text>
          <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
            Fotografía un plato o etiqueta nutricional, o escribe un menú completo para desglosarlo
            automáticamente.
          </Text>
        </Card>
      ) : (
        mealsForSelectedDate.map((meal) => (
          <Pressable
            key={meal.id}
            onPress={() => router.push({ pathname: '/meal/[id]', params: { id: String(meal.id) } })}>
            <Card style={styles.mealCard}>
              <View style={styles.mealRow}>
                {meal.imageUri ? (
                  <Image source={{ uri: meal.imageUri }} style={styles.mealThumb} />
                ) : (
                  <View
                    style={[
                      styles.mealThumb,
                      styles.mealThumbFallback,
                      { backgroundColor: palette.surfaceElevated },
                    ]}>
                    <Ionicons
                      name={
                        meal.kind === 'label'
                          ? 'barcode-outline'
                          : meal.kind === 'text'
                          ? 'create-outline'
                          : 'restaurant-outline'
                      }
                      size={22}
                      color={palette.textMuted}
                    />
                  </View>
                )}

                <View style={{ flex: 1 }}>
                  <View style={styles.mealTopRow}>
                    <Text style={[styles.mealName, { color: palette.text }]} numberOfLines={1}>
                      {meal.name}
                    </Text>
                    <VerdictBadge verdict={meal.verdict} compact />
                  </View>
                  <Text style={[styles.mealMeta, { color: palette.textMuted }]}>
                    {formatTimeSpanish(meal.loggedAt)} ·{' '}
                    {meal.kind === 'label'
                      ? 'Etiqueta'
                      : meal.kind === 'text'
                      ? 'Descripción'
                      : 'Plato'}{' '}
                    · {meal.servingDescription}
                  </Text>
                  <Text style={[styles.mealMacros, { color: palette.textSecondary }]}>
                    Sat: <Text style={{ fontWeight: '700' }}>{meal.nutrients.saturatedFatG}g</Text> ·
                    Azúcar: <Text style={{ fontWeight: '700' }}>{meal.nutrients.sugarG}g</Text>
                    {meal.nutrients.vitaminDMcg > 0 ? (
                      <>
                        {' · '}Vit D:{' '}
                        <Text style={{ fontWeight: '700' }}>{meal.nutrients.vitaminDMcg}µg</Text>
                      </>
                    ) : null}{' '}
                    · {meal.nutrients.calories} kcal
                  </Text>
                </View>
              </View>
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 36 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  dateArrow: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateLabelWrap: { alignItems: 'center' },
  dateTitle: { fontSize: 17, fontWeight: '800', textTransform: 'capitalize' },
  dateSub: { fontSize: 12 },
  labBanner: { paddingVertical: 12 },
  labBannerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  labBannerTitle: { fontSize: 14, fontWeight: '700' },
  labBannerSub: { fontSize: 12.5, marginTop: 2 },
  sectionTitle: { fontSize: 16.5, fontWeight: '700', marginBottom: 12 },
  focusWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  focusChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  focusChipText: { fontSize: 11.5, fontWeight: '700' },
  toggleSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    marginBottom: 4,
  },
  toggleSecondaryText: { fontSize: 12.5, fontWeight: '700' },
  scanCta: {
    marginTop: 6,
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  scanCtaText: { fontSize: 15, fontWeight: '700' },
  listHeader: { marginBottom: 10, marginTop: 4 },
  emptyCard: { alignItems: 'center', paddingVertical: 28, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  mealCard: { padding: 12, marginBottom: 10 },
  mealRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  mealThumb: { width: 62, height: 62, borderRadius: 12 },
  mealThumbFallback: { alignItems: 'center', justifyContent: 'center' },
  mealTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mealName: { flex: 1, fontSize: 15, fontWeight: '700' },
  mealMeta: { fontSize: 12, marginTop: 2 },
  mealMacros: { fontSize: 12.5, marginTop: 4 },
});
