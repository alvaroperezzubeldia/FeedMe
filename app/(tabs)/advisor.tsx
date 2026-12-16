import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Card } from '@/src/components/Card';
import { DailyImpactPreview } from '@/src/components/DailyImpactPreview';
import { VerdictBadge } from '@/src/components/VerdictBadge';
import { useFeedMe } from '@/src/context/FeedMeContext';
import {
  clearAdvisorMessagesForDate,
  getFoodPreferences,
  insertAdvisorMessage,
  listAdvisorMessagesForDate,
  saveFoodPreferences,
} from '@/src/db/repository';
import { toDateKey } from '@/src/domain/dates';
import { askNutritionAdvisor } from '@/src/services/ai/aiClient';
import { prepareImageForAI, PreparedMedia } from '@/src/services/imagePrep';
import { useAppTheme } from '@/src/theme/colors';
import { AdvisorChatEntry, AdvisorSuggestion } from '@/src/types/models';

const QUICK_PROMPTS = [
  { label: '¿Qué ceno hoy?', query: '¿Qué me recomiendas cenar hoy según lo que me queda del día?' },
  { label: 'Merienda sana', query: 'Dame ideas de merienda o picoteo que encajen con mis límites de hoy.' },
  { label: 'Subir Vitamina D', query: '¿Qué alimentos puedo tomar hoy para subir mi vitamina D sin subir el colesterol?' },
  { label: 'Bajar LDL', query: '¿Qué puedo comer hoy que me ayude activamente a bajar el colesterol LDL?' },
  { label: 'Comer fuera', query: 'Voy a comer fuera hoy: ¿qué platos de restaurante me convienen más con mi margen restante?' },
];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export default function AdvisorScreen() {
  const { palette } = useAppTheme();
  const {
    aiSettings,
    userProfile,
    latestLabReport,
    targets,
    todayTotals,
    addMeal,
    setSelectedDate,
  } = useFeedMe();

  const [todayKey] = useState(() => toDateKey());
  const [question, setQuestion] = useState('');
  const [attachedUri, setAttachedUri] = useState<string | null>(null);
  const [lastFailedAttempt, setLastFailedAttempt] = useState<{
    question: string;
    media?: PreparedMedia;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState('Consultando...');
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<AdvisorChatEntry[]>([]);
  const [preferences, setPreferences] = useState<string[]>([]);
  const [savingTitle, setSavingTitle] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadState = useCallback(async () => {
    const [msgs, prefs] = await Promise.all([
      listAdvisorMessagesForDate(todayKey),
      getFoodPreferences(),
    ]);
    setEntries(msgs);
    setPreferences(prefs);
  }, [todayKey]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const remaining = useMemo(() => {
    return {
      satFat: round1(targets.maxSaturatedFatG - todayTotals.saturatedFatG),
      sugar: round1(targets.maxSugarG - (todayTotals.addedSugarG ?? 0)),
      fiberLeft: Math.max(0, round1(targets.minFiberG - todayTotals.fiberG)),
      vitDLeft: Math.max(0, round1(targets.minVitaminDMcg - (todayTotals.vitaminDMcg ?? 0))),
    };
  }, [targets, todayTotals]);

  const handlePickCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso requerido', 'Activa el permiso de cámara para fotografiar tu nevera o despensa.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (!res.canceled && res.assets[0]) {
      setAttachedUri(res.assets[0].uri);
    }
  };

  const handlePickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso requerido', 'Activa el permiso de galería para elegir una foto.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.85 });
    if (!res.canceled && res.assets[0]) {
      setAttachedUri(res.assets[0].uri);
    }
  };

  const runQuery = async (
    textToAsk: string,
    overrideImageUri?: string | null,
    overridePrepared?: PreparedMedia
  ) => {
    const imageToUse = overrideImageUri !== undefined ? overrideImageUri : attachedUri;
    const trimmed =
      textToAsk.trim() ||
      (imageToUse || overridePrepared
        ? 'Mira lo que tengo en esta foto (frigorífico/despensa) y recomiéndame qué puedo preparar hoy según mi margen restante.'
        : '');

    if (!trimmed) {
      Alert.alert(
        'Escribe o adjunta una foto',
        'Pregunta qué puedes cenar, qué alimentos no te gustan o adjunta una foto de tu frigorífico o despensa.'
      );
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    // Borrar el cuadro de texto y el adjunto al enviar
    setQuestion('');
    setAttachedUri(null);
    setError(null);
    setProgressText(
      imageToUse || overridePrepared ? 'Optimizando foto...' : 'Evaluando tu margen diario...'
    );
    setLoading(true);

    let preparedMedia: PreparedMedia | undefined = overridePrepared;
    try {
      if (!preparedMedia && imageToUse) {
        preparedMedia = await prepareImageForAI(imageToUse);
      }
      setLastFailedAttempt({ question: trimmed, media: preparedMedia });

      const history = entries
        .filter((e) => !e.response.offTopic)
        .map((e) => ({
          question: e.question,
          answer: e.response.answer,
        }));

      const result = await askNutritionAdvisor({
        settings: aiSettings,
        question: trimmed,
        labReport: latestLabReport,
        targets,
        consumedToday: todayTotals,
        userProfile,
        preferences,
        history,
        media: preparedMedia
          ? { base64: preparedMedia.base64, mimeType: preparedMedia.mimeType }
          : undefined,
        signal: controller.signal,
        onStatus: setProgressText,
      });

      const savedEntry = await insertAdvisorMessage({
        dateKey: todayKey,
        question: trimmed,
        response: result,
      });
      setEntries((prev) => [
        ...prev,
        { ...savedEntry, imageUri: preparedMedia?.uri ?? null },
      ]);
      setLastFailedAttempt(null);

      if (!result.offTopic && textToAsk.trim().length > 0 && result.newPreferences.length > 0) {
        const merged = await saveFoodPreferences([...preferences, ...result.newPreferences]);
        setPreferences(merged);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la consulta.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const handleClearTodayChat = () => {
    Alert.alert(
      'Limpiar conversación de hoy',
      'Se borrarán los mensajes de hoy, pero tus preferencias y gustos guardados se mantendrán.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpiar',
          style: 'destructive',
          onPress: async () => {
            await clearAdvisorMessagesForDate(todayKey);
            setEntries([]);
            setError(null);
          },
        },
      ]
    );
  };

  const handleRemovePreference = async (prefToRemove: string) => {
    const next = await saveFoodPreferences(preferences.filter((p) => p !== prefToRemove));
    setPreferences(next);
  };

  const handleSaveSuggestion = async (suggestion: AdvisorSuggestion) => {
    setSavingTitle(suggestion.title);
    try {
      const currentDayKey = toDateKey();
      await addMeal({
        loggedAt: new Date().toISOString(),
        dateKey: currentDayKey,
        kind: 'text',
        name: suggestion.title,
        brand: null,
        imageUri: null,
        servingDescription: suggestion.portion,
        servingMultiplier: 1,
        consumedGrams: null,
        nutrients: suggestion.nutrients,
        verdict: suggestion.cholesterolEffect === 'may_raise' ? 'amber' : 'green',
        verdictReason: suggestion.why,
        recommendation: 'Registrado desde el Asesor diario.',
        ingredients: [],
        warnings: [],
      });
      setSelectedDate(currentDayKey);
      Alert.alert('Guardado en Hoy', `"${suggestion.title}" se ha añadido a tu diario de hoy.`);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setSavingTitle(null);
    }
  };

  const handleSaveImpact = async (entry: AdvisorChatEntry) => {
    const imp = entry.response.estimatedImpact;
    if (!imp) return;
    setSavingTitle(imp.name);
    try {
      const currentDayKey = toDateKey();
      await addMeal({
        loggedAt: new Date().toISOString(),
        dateKey: currentDayKey,
        kind: 'text',
        name: imp.name,
        brand: null,
        imageUri: null,
        servingDescription: imp.servingDescription,
        servingMultiplier: 1,
        consumedGrams: null,
        nutrients: imp.nutrients,
        verdict: entry.response.verdict,
        verdictReason: entry.response.cholesterolNote || entry.response.answer,
        recommendation: entry.response.answer,
        ingredients: [],
        warnings: [],
      });
      setSelectedDate(currentDayKey);
      router.push('/(tabs)');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setSavingTitle(null);
    }
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      {/* Margen restante de hoy */}
      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Tu margen restante hoy</Text>
        <View style={styles.budgetGrid}>
          <View
            style={[
              styles.budgetTile,
              { backgroundColor: remaining.satFat <= 0 ? palette.redSoft : palette.greenSoft },
            ]}>
            <Text
              style={[
                styles.budgetVal,
                { color: remaining.satFat <= 0 ? palette.red : palette.green },
              ]}>
              {remaining.satFat <= 0 ? '0 g' : `${remaining.satFat} g`}
            </Text>
            <Text style={[styles.budgetLbl, { color: palette.textSecondary }]}>
              Grasas sat. libres
            </Text>
          </View>

          <View
            style={[
              styles.budgetTile,
              { backgroundColor: remaining.sugar <= 0 ? palette.redSoft : palette.blueSoft },
            ]}>
            <Text
              style={[
                styles.budgetVal,
                { color: remaining.sugar <= 0 ? palette.red : palette.blue },
              ]}>
              {remaining.sugar <= 0 ? '0 g' : `${remaining.sugar} g`}
            </Text>
            <Text style={[styles.budgetLbl, { color: palette.textSecondary }]}>
              Azúcares añad. libres
            </Text>
          </View>

          <View style={[styles.budgetTile, { backgroundColor: palette.primarySoft }]}>
            <Text style={[styles.budgetVal, { color: palette.primary }]}>
              {remaining.fiberLeft === 0 ? '¡Listo!' : `+${remaining.fiberLeft} g`}
            </Text>
            <Text style={[styles.budgetLbl, { color: palette.textSecondary }]}>Fibra pendiente</Text>
          </View>

          <View style={[styles.budgetTile, { backgroundColor: palette.lavenderSoft }]}>
            <Text style={[styles.budgetVal, { color: palette.lavender }]}>
              {remaining.vitDLeft === 0 ? '¡Listo!' : `+${remaining.vitDLeft} µg`}
            </Text>
            <Text style={[styles.budgetLbl, { color: palette.textSecondary }]}>
              Vit. D pendiente
            </Text>
          </View>
        </View>
      </Card>

      {/* Preferencias alimentarias permanentes */}
      {preferences.length > 0 && (
        <Card style={{ paddingVertical: 14 }}>
          <Text style={[styles.prefTitle, { color: palette.text }]}>
            Gustos y exclusiones recordados siempre
          </Text>
          <View style={styles.prefWrap}>
            {preferences.map((pref) => (
              <Pressable
                key={pref}
                onPress={() => handleRemovePreference(pref)}
                style={[
                  styles.prefChip,
                  { backgroundColor: palette.peachSoft, borderColor: '#F4D5C2' },
                ]}>
                <Text style={[styles.prefChipText, { color: palette.peach }]}>{pref}</Text>
                <Ionicons name="close" size={14} color={palette.peach} />
              </Pressable>
            ))}
          </View>
        </Card>
      )}

      {/* Caja de consulta */}
      <Card>
        <View style={styles.titleRow}>
          <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 0 }]}>
            Consulta de hoy
          </Text>
          {entries.length > 0 && (
            <Pressable onPress={handleClearTodayChat}>
              <Text style={[styles.clearLink, { color: palette.textMuted }]}>Limpiar hoy</Text>
            </Pressable>
          )}
        </View>

        <Text style={[styles.helperText, { color: palette.textSecondary }]}>
          Recuerda tu conversación de hoy (mañana empieza nueva). Puedes adjuntar una foto de tu
          frigorífico o despensa, y si le dices que algo no te gusta lo recordará siempre.
        </Text>

        <View style={styles.quickWrap}>
          {QUICK_PROMPTS.map((item) => (
            <Pressable
              key={item.label}
              disabled={loading}
              onPress={() => runQuery(item.query, null)}
              style={[
                styles.quickChip,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}>
              <Text style={[styles.quickChipText, { color: palette.text }]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>

        {attachedUri && (
          <View style={styles.attachPreviewWrap}>
            <Image source={{ uri: attachedUri }} style={styles.attachPreview} resizeMode="cover" />
            <Pressable
              onPress={() => setAttachedUri(null)}
              style={[styles.removeAttachBtn, { backgroundColor: palette.surface }]}>
              <Ionicons name="close" size={16} color={palette.text} />
            </Pressable>
          </View>
        )}

        <TextInput
          value={question}
          onChangeText={setQuestion}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          placeholder="Ej: ¿Qué preparo con lo de la foto?, ¿puedo cenar tortilla?, o No me gustan las sardinas"
          placeholderTextColor={palette.textMuted}
          style={[
            styles.inputArea,
            {
              color: palette.text,
              borderColor: palette.border,
              backgroundColor: palette.surfaceElevated,
            },
          ]}
        />

        <View style={styles.attachActionsRow}>
          <Pressable
            onPress={handlePickCamera}
            disabled={loading}
            style={[
              styles.attachBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}>
            <Ionicons name="camera-outline" size={17} color={palette.primary} />
            <Text style={[styles.attachBtnText, { color: palette.text }]}>Foto nevera</Text>
          </Pressable>
          <Pressable
            onPress={handlePickGallery}
            disabled={loading}
            style={[
              styles.attachBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}>
            <Ionicons name="images-outline" size={17} color={palette.primary} />
            <Text style={[styles.attachBtnText, { color: palette.text }]}>Galería</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => runQuery(question)}
          disabled={loading}
          style={[styles.primaryBtn, { backgroundColor: palette.primary }]}>
          {loading ? (
            <ActivityIndicator size="small" color={palette.primaryText} />
          ) : (
            <>
              <Ionicons name="sparkles" size={18} color={palette.primaryText} />
              <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
                Consultar al asesor
              </Text>
            </>
          )}
        </Pressable>

        <Text style={[styles.providerHint, { color: palette.textMuted }]} numberOfLines={1}>
          Motor activo: {aiSettings.provider === 'gemini' ? 'Gemini' : 'OpenRouter'} ·{' '}
          {aiSettings.provider === 'gemini' ? aiSettings.geminiModel : aiSettings.openRouterModel}
        </Text>
      </Card>

      {loading && (
        <Card style={styles.loadingCard}>
          <ActivityIndicator size="large" color={palette.primary} />
          <Text style={[styles.loadingText, { color: palette.text }]}>{progressText}</Text>
          <Pressable
            onPress={handleCancel}
            style={[styles.cancelBtn, { borderColor: palette.border }]}>
            <Text style={[styles.cancelText, { color: palette.textSecondary }]}>Cancelar</Text>
          </Pressable>
        </Card>
      )}

      {error && !loading && (
        <Card style={{ backgroundColor: palette.redSoft, borderColor: '#F4C7C9' }}>
          <Text style={[styles.errorText, { color: palette.red }]}>{error}</Text>
          <View style={styles.errorActionsRow}>
            {lastFailedAttempt && (
              <Pressable
                onPress={() =>
                  runQuery(lastFailedAttempt.question, null, lastFailedAttempt.media)
                }
                style={[styles.primaryBtn, { flex: 1.2, backgroundColor: palette.primary }]}>
                <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
                  Reintentar
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => router.push('/(tabs)/settings')}
              style={[
                styles.secondaryBtn,
                { flex: 1, borderColor: palette.red, backgroundColor: palette.surface },
              ]}>
              <Text style={[styles.secondaryBtnText, { color: palette.red }]}>Ajustes IA</Text>
            </Pressable>
          </View>
        </Card>
      )}

      {/* Hilo de conversación del día (más reciente arriba para lectura inmediata) */}
      {[...entries].reverse().map((entry) => (
        <Card key={entry.id}>
          <View style={[styles.userBubble, { backgroundColor: palette.surfaceElevated }]}>
            <Text style={[styles.userBubbleLabel, { color: palette.textMuted }]}>Tu consulta</Text>
            {entry.imageUri && (
              <Image
                source={{ uri: entry.imageUri }}
                style={styles.bubbleThumb}
                resizeMode="cover"
              />
            )}
            <Text style={[styles.userBubbleText, { color: palette.text }]}>{entry.question}</Text>
          </View>

          <View style={styles.answerHeader}>
            <Text style={[styles.answerTitle, { color: palette.text }]}>Asesor</Text>
            {entry.response.offTopic ? (
              <View style={[styles.offTopicPill, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.offTopicPillText, { color: palette.textMuted }]}>
                  Solo nutrición
                </Text>
              </View>
            ) : (
              <VerdictBadge verdict={entry.response.verdict} compact />
            )}
          </View>

          <Text style={[styles.answerText, { color: palette.text }]}>{entry.response.answer}</Text>

          {!!entry.response.cholesterolNote && (
            <View style={[styles.cholNoteBox, { backgroundColor: palette.primarySoft }]}>
              <Ionicons name="heart-outline" size={16} color={palette.green} />
              <Text style={[styles.cholNoteText, { color: palette.green }]}>
                {entry.response.cholesterolNote}
              </Text>
            </View>
          )}

          {entry.response.newPreferences.length > 0 && (
            <View style={[styles.savedPrefBanner, { backgroundColor: palette.peachSoft }]}>
              <Ionicons name="bookmark-outline" size={15} color={palette.peach} />
              <Text style={[styles.savedPrefText, { color: palette.peach }]}>
                Recordado para siempre: {entry.response.newPreferences.join(' · ')}
              </Text>
            </View>
          )}

          {entry.response.estimatedImpact && (
            <View style={{ marginTop: 6 }}>
              <DailyImpactPreview
                title={`Impacto de "${entry.response.estimatedImpact.name}" (${entry.response.estimatedImpact.servingDescription})`}
                current={todayTotals}
                addition={entry.response.estimatedImpact.nutrients}
                targets={targets}
              />
              <Pressable
                onPress={() => handleSaveImpact(entry)}
                disabled={savingTitle !== null}
                style={[
                  styles.secondaryBtn,
                  { borderColor: palette.primary, backgroundColor: palette.surface },
                ]}>
                {savingTitle === entry.response.estimatedImpact.name ? (
                  <ActivityIndicator size="small" color={palette.primary} />
                ) : (
                  <Text style={[styles.secondaryBtnText, { color: palette.primary }]}>
                    Me lo voy a tomar · Guardar en Hoy
                  </Text>
                )}
              </Pressable>
            </View>
          )}

          {entry.response.suggestions.length > 0 && (
            <View style={{ marginTop: 14 }}>
              <Text style={[styles.subHeading, { color: palette.text }]}>
                Opciones recomendadas
              </Text>
              {entry.response.suggestions.map((sug, idx) => (
                <View
                  key={`${entry.id}-${sug.title}-${idx}`}
                  style={[
                    styles.suggestionCard,
                    {
                      backgroundColor: palette.surfaceElevated,
                      borderColor: palette.border,
                    },
                  ]}>
                  <View style={styles.sugHeader}>
                    <Text style={[styles.sugTitle, { color: palette.text }]}>{sug.title}</Text>
                    {sug.cholesterolEffect === 'helps_lower' && (
                      <View style={[styles.cholPill, { backgroundColor: palette.greenSoft }]}>
                        <Text style={[styles.cholPillText, { color: palette.green }]}>
                          Baja LDL
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.sugPortion, { color: palette.textMuted }]}>
                    {sug.portion}
                  </Text>
                  {!!sug.why && (
                    <Text style={[styles.sugWhy, { color: palette.textSecondary }]}>{sug.why}</Text>
                  )}
                  <Text style={[styles.sugMacros, { color: palette.text }]}>
                    Sat {sug.nutrients.saturatedFatG}g · Azúcar {sug.nutrients.sugarG}g · Fibra{' '}
                    {sug.nutrients.fiberG}g
                    {sug.nutrients.vitaminDMcg > 0 ? ` · Vit D ${sug.nutrients.vitaminDMcg}µg` : ''}{' '}
                    · {sug.nutrients.calories} kcal
                  </Text>

                  <Pressable
                    onPress={() => handleSaveSuggestion(sug)}
                    disabled={savingTitle !== null}
                    style={[styles.addSugBtn, { backgroundColor: palette.primarySoft }]}>
                    {savingTitle === sug.title ? (
                      <ActivityIndicator size="small" color={palette.primary} />
                    ) : (
                      <>
                        <Ionicons name="add-circle-outline" size={16} color={palette.primary} />
                        <Text style={[styles.addSugText, { color: palette.primary }]}>
                          Añadir a Hoy
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 36 },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  sectionTitle: { fontSize: 16.5, fontWeight: '700', marginBottom: 12, letterSpacing: -0.2 },
  clearLink: { fontSize: 12.5, fontWeight: '600' },
  helperText: { fontSize: 12.5, lineHeight: 18, marginBottom: 12 },
  budgetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  budgetTile: { width: '48.5%', borderRadius: 12, padding: 12 },
  budgetVal: { fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  budgetLbl: { fontSize: 12, marginTop: 2, fontWeight: '500' },
  prefTitle: { fontSize: 13.5, fontWeight: '700', marginBottom: 8 },
  prefWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  prefChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  prefChipText: { fontSize: 12, fontWeight: '600' },
  quickWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
  quickChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  quickChipText: { fontSize: 12.5, fontWeight: '600' },
  inputArea: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 76,
    marginBottom: 10,
  },
  attachPreviewWrap: {
    position: 'relative',
    marginBottom: 10,
  },
  attachPreview: {
    width: '100%',
    height: 160,
    borderRadius: 12,
  },
  removeAttachBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  attachBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
  },
  attachBtnText: { fontSize: 13, fontWeight: '600' },
  bubbleThumb: {
    width: '100%',
    height: 130,
    borderRadius: 10,
    marginBottom: 6,
  },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { fontSize: 14.5, fontWeight: '700' },
  secondaryBtn: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 13.5, fontWeight: '700' },
  loadingCard: { alignItems: 'center', gap: 10, paddingVertical: 22 },
  loadingText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  cancelBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  cancelText: { fontSize: 13, fontWeight: '600' },
  providerHint: { fontSize: 12, marginTop: 10, textAlign: 'center' },
  errorText: { fontSize: 13, lineHeight: 19 },
  errorActionsRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  userBubble: {
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
  },
  userBubbleLabel: { fontSize: 11, fontWeight: '700', marginBottom: 3 },
  userBubbleText: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  answerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  answerTitle: { fontSize: 15, fontWeight: '700' },
  offTopicPill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  offTopicPillText: { fontSize: 11.5, fontWeight: '600' },
  answerText: { fontSize: 14, lineHeight: 21, marginBottom: 10 },
  cholNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    padding: 11,
    marginBottom: 10,
  },
  cholNoteText: { flex: 1, fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
  savedPrefBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  savedPrefText: { flex: 1, fontSize: 12, fontWeight: '600' },
  subHeading: { fontSize: 14, fontWeight: '700', marginBottom: 8 },
  suggestionCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  sugHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sugTitle: { flex: 1, fontSize: 15, fontWeight: '700' },
  cholPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  cholPillText: { fontSize: 11, fontWeight: '700' },
  sugPortion: { fontSize: 12, marginTop: 2 },
  sugWhy: { fontSize: 13, lineHeight: 18, marginTop: 5 },
  sugMacros: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 7,
    fontVariant: ['tabular-nums'],
  },
  addSugBtn: {
    marginTop: 10,
    borderRadius: 10,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addSugText: { fontSize: 13, fontWeight: '700' },
});
