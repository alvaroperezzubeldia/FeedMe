import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { SavedProductsPanel } from '@/src/components/SavedProductsPanel';
import { VerdictBadge } from '@/src/components/VerdictBadge';
import { useFeedMe } from '@/src/context/FeedMeContext';
import { formatDateKeySpanish, shiftDateKey, toDateKey } from '@/src/domain/dates';
import {
  evaluateMealImpact,
  nutritionForGrams,
  scaleNutrition,
  sumNutritionList,
} from '@/src/domain/nutritionScoring';
import {
  analyzeFoodImage,
  analyzeFoodText,
  refineFoodAnalysis,
} from '@/src/services/ai/aiClient';
import {
  AIHealthSnapshot,
  getAIHealthSnapshot,
  subscribeAIHealth,
} from '@/src/services/ai/providerHealth';
import { prepareImageForAI, PreparedMedia } from '@/src/services/imagePrep';
import { useAppTheme } from '@/src/theme/colors';
import { FoodAnalysisResult, FoodScanMode, SavedFood, TrafficLight } from '@/src/types/models';

const PORTION_MULTIPLIERS = [0.5, 0.75, 1, 1.5, 2];
const LABEL_GRAM_PRESETS = [25, 50, 100, 150];

type InputMethod = 'photo' | 'text' | 'products';

export default function ScanScreen() {
  const { palette } = useAppTheme();
  const {
    aiSettings,
    userProfile,
    latestLabReport,
    targets,
    todayTotals,
    selectedDate,
    setSelectedDate,
    addMeal,
    savedFoods,
    saveProduct,
    editSavedProduct,
    removeSavedProduct,
  } = useFeedMe();

  const [inputMethod, setInputMethod] = useState<InputMethod>('photo');
  const [mode, setMode] = useState<FoodScanMode>('auto');
  const [targetDateKey, setTargetDateKey] = useState<string>(() => selectedDate || toDateKey());
  const [photoNote, setPhotoNote] = useState('');
  const [textDescription, setTextDescription] = useState('');

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [preparedMedia, setPreparedMedia] = useState<PreparedMedia | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [progressText, setProgressText] = useState('Preparando análisis...');
  const [saving, setSaving] = useState(false);
  const [analysis, setAnalysis] = useState<FoodAnalysisResult | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastAttemptType, setLastAttemptType] = useState<'photo' | 'text' | null>(null);
  const [aiHealth, setAiHealth] = useState<AIHealthSnapshot>(() => getAIHealthSnapshot());
  const abortRef = useRef<AbortController | null>(null);

  const [multiplier, setMultiplier] = useState(1);
  const [gramsInput, setGramsInput] = useState('100');
  const [selectedItemIndexes, setSelectedItemIndexes] = useState<number[]>([]);
  const [refineNote, setRefineNote] = useState('');
  const [refining, setRefining] = useState(false);
  const [savedToLibrary, setSavedToLibrary] = useState(false);

  useEffect(() => {
    setTargetDateKey(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    return subscribeAIHealth(setAiHealth);
  }, []);

  const applyResult = (result: FoodAnalysisResult, alreadySaved = false) => {
    setAnalysis(result);
    setMultiplier(1);
    setGramsInput(String(result.servingGrams ?? 100));
    setSelectedItemIndexes(result.items.map((_, idx) => idx));
    setSavedToLibrary(alreadySaved);
  };

  const handleUseSavedProduct = (product: SavedFood) => {
    setImageUri(product.imageUri);
    setPreparedMedia(null);
    setLastError(null);
    applyResult(
      {
        kind: product.kind,
        name: product.name,
        brand: product.brand,
        servingDescription: product.servingDescription,
        servingGrams: product.servingGrams,
        confidence: 'high',
        ingredients: [],
        nutrientsPerServing: product.nutrientsPerServing,
        nutrientsPer100g: product.nutrientsPer100g,
        verdict: product.verdict,
        verdictReason: product.verdictReason,
        cholesterolEffect: product.cholesterolEffect,
        cholesterolNote: product.cholesterolNote,
        recommendation: product.recommendation,
        warnings: [],
        items: [],
      },
      true
    );
  };

  const handleSaveToLibrary = async () => {
    if (!analysis || !computedNutrients) return;
    const currentServing = useGramsMode
      ? `${gramsInput || '100'} g`
      : multiplier === 1
      ? analysis.servingDescription
      : `${multiplier}x (${analysis.servingDescription})`;
    const grams = useGramsMode
      ? Number(gramsInput.replace(',', '.')) || null
      : analysis.servingGrams;

    await saveProduct({
      name: analysis.name,
      brand: analysis.brand,
      kind: analysis.kind,
      servingDescription: currentServing,
      servingGrams: grams,
      nutrientsPerServing: computedNutrients,
      nutrientsPer100g: analysis.nutrientsPer100g,
      verdict: effectiveVerdict,
      verdictReason: analysis.verdictReason,
      cholesterolEffect: analysis.cholesterolEffect,
      cholesterolNote: analysis.cholesterolNote,
      recommendation: analysis.recommendation,
      imageUri,
    });
    setSavedToLibrary(true);
    Alert.alert(
      'Guardado en Mis productos',
      `"${analysis.name}" ya está disponible en Mis productos para reutilizarlo o mencionarlo al escribir.`
    );
  };

  const handleMentionProduct = (product: SavedFood) => {
    const label = product.brand ? `${product.name} (${product.brand})` : product.name;
    setTextDescription((prev) => (prev.trim() ? `${prev.trim()}, ${label}` : label));
  };

  const handleAIError = (e: unknown) => {
    const message =
      e instanceof Error ? e.message : 'No se pudo completar el análisis. Pulsa Reintentar.';
    setLastError(message);
  };

  const handleCancelAnalysis = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setAnalyzing(false);
  };

  const analyzePreparedMedia = async (prepared: PreparedMedia) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setAnalysis(null);
    setLastError(null);
    setLastAttemptType('photo');
    setProgressText('Conectando con la IA...');
    setAnalyzing(true);
    try {
      const result = await analyzeFoodImage({
        settings: aiSettings,
        base64: prepared.base64,
        mimeType: prepared.mimeType,
        mode,
        labReport: latestLabReport,
        targets,
        consumedToday: todayTotals,
        userProfile,
        userNote: photoNote,
        signal: controller.signal,
        onStatus: setProgressText,
      });
      applyResult(result);
    } catch (e) {
      handleAIError(e);
    } finally {
      setAnalyzing(false);
    }
  };

  const runImageAnalysis = async (uri: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setImageUri(uri);
    setAnalysis(null);
    setLastError(null);
    setLastAttemptType('photo');
    setProgressText('Optimizando foto...');
    setAnalyzing(true);
    try {
      const prepared = await prepareImageForAI(uri);
      setImageUri(prepared.uri);
      setPreparedMedia(prepared);
      const result = await analyzeFoodImage({
        settings: aiSettings,
        base64: prepared.base64,
        mimeType: prepared.mimeType,
        mode,
        labReport: latestLabReport,
        targets,
        consumedToday: todayTotals,
        userProfile,
        userNote: photoNote,
        signal: controller.signal,
        onStatus: setProgressText,
      });
      applyResult(result);
    } catch (e) {
      handleAIError(e);
    } finally {
      setAnalyzing(false);
    }
  };

  const runTextAnalysis = async () => {
    if (!textDescription.trim()) {
      Alert.alert(
        'Escribe una descripción',
        'Indica un plato o un menú completo (ej. "Menú: lentejas, merluza a la plancha, pan integral y yogur natural").'
      );
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setImageUri(null);
    setPreparedMedia(null);
    setAnalysis(null);
    setLastError(null);
    setLastAttemptType('text');
    setProgressText('Analizando descripción...');
    setAnalyzing(true);
    try {
      const result = await analyzeFoodText({
        settings: aiSettings,
        description: textDescription.trim(),
        labReport: latestLabReport,
        targets,
        consumedToday: todayTotals,
        userProfile,
        savedFoods,
        signal: controller.signal,
        onStatus: setProgressText,
      });
      applyResult(result);
    } catch (e) {
      handleAIError(e);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRetry = async () => {
    if (lastAttemptType === 'photo' && preparedMedia) {
      await analyzePreparedMedia(preparedMedia);
    } else if (lastAttemptType === 'photo' && imageUri) {
      await runImageAnalysis(imageUri);
    } else if (lastAttemptType === 'text' && textDescription.trim()) {
      await runTextAnalysis();
    }
  };

  const handleCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso requerido', 'Activa el permiso de cámara para fotografiar tus comidas.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (!res.canceled && res.assets[0]) {
      await runImageAnalysis(res.assets[0].uri);
    }
  };

  const handleGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso requerido', 'Activa el permiso de galería para elegir una foto.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.85 });
    if (!res.canceled && res.assets[0]) {
      await runImageAnalysis(res.assets[0].uri);
    }
  };

  const hasBreakdown = Boolean(analysis && analysis.items.length > 1);
  const selectedItems = useMemo(() => {
    if (!analysis || !hasBreakdown) return [];
    return analysis.items.filter((_, idx) => selectedItemIndexes.includes(idx));
  }, [analysis, hasBreakdown, selectedItemIndexes]);

  const toggleItemSelection = (idx: number) => {
    setSelectedItemIndexes((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const useGramsMode = Boolean(
    analysis?.kind === 'label' && analysis.nutrientsPer100g && !hasBreakdown
  );

  const computedNutrients = useMemo(() => {
    if (!analysis) return null;
    if (hasBreakdown) {
      const summed = sumNutritionList(selectedItems.map((i) => i.nutrients));
      return scaleNutrition(summed, multiplier);
    }
    if (useGramsMode && analysis.nutrientsPer100g) {
      const grams = Number(gramsInput.replace(',', '.'));
      return nutritionForGrams(
        analysis.nutrientsPer100g,
        Number.isFinite(grams) && grams > 0 ? grams : 0
      );
    }
    return scaleNutrition(analysis.nutrientsPerServing, multiplier);
  }, [analysis, hasBreakdown, selectedItems, useGramsMode, gramsInput, multiplier]);

  const liveEvaluation = useMemo(() => {
    if (!computedNutrients) return null;
    return evaluateMealImpact(computedNutrients, targets, todayTotals);
  }, [computedNutrients, targets, todayTotals]);

  const effectiveVerdict: TrafficLight = useMemo(() => {
    if (!analysis || !liveEvaluation) return 'green';
    const order: Record<TrafficLight, number> = { green: 0, amber: 1, red: 2 };
    if (useGramsMode || multiplier !== 1 || hasBreakdown) {
      return liveEvaluation.verdict;
    }
    return order[liveEvaluation.verdict] > order[analysis.verdict]
      ? liveEvaluation.verdict
      : analysis.verdict;
  }, [analysis, liveEvaluation, useGramsMode, multiplier, hasBreakdown]);

  const resetAfterSave = () => {
    setSelectedDate(targetDateKey);
    setAnalysis(null);
    setImageUri(null);
    setPreparedMedia(null);
    setLastError(null);
    setTextDescription('');
    setPhotoNote('');
    router.push('/(tabs)');
  };

  const handleSaveSeparateItems = async () => {
    if (!analysis || selectedItems.length === 0) {
      Alert.alert('Sin alimentos seleccionados', 'Marca al menos un alimento del desglose.');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      for (const item of selectedItems) {
        const scaled = scaleNutrition(item.nutrients, multiplier);
        await addMeal({
          loggedAt: nowIso,
          dateKey: targetDateKey,
          kind: analysis.kind,
          name: item.name,
          brand: null,
          imageUri,
          servingDescription:
            multiplier === 1
              ? item.servingDescription
              : `${multiplier}x (${item.servingDescription})`,
          servingMultiplier: multiplier,
          consumedGrams: item.servingGrams,
          nutrients: scaled,
          verdict: item.verdict,
          verdictReason: item.verdictReason,
          recommendation: analysis.recommendation,
          ingredients: [],
          warnings: [],
        });
      }
      resetAfterSave();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudieron guardar los alimentos.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCombined = async () => {
    if (!analysis || !computedNutrients) return;
    if (hasBreakdown && selectedItems.length === 0) {
      Alert.alert('Sin alimentos seleccionados', 'Marca al menos un alimento del desglose.');
      return;
    }
    setSaving(true);
    try {
      const grams = useGramsMode
        ? Number(gramsInput.replace(',', '.')) || null
        : analysis.servingGrams;
      await addMeal({
        loggedAt: new Date().toISOString(),
        dateKey: targetDateKey,
        kind: analysis.kind,
        name: analysis.name,
        brand: analysis.brand,
        imageUri,
        servingDescription: useGramsMode
          ? `${grams ?? 100} g`
          : multiplier === 1
          ? analysis.servingDescription
          : `${multiplier}x (${analysis.servingDescription})`,
        servingMultiplier: useGramsMode ? 1 : multiplier,
        consumedGrams: grams,
        nutrients: computedNutrients,
        verdict: effectiveVerdict,
        verdictReason: analysis.verdictReason,
        recommendation: analysis.recommendation,
        ingredients: hasBreakdown
          ? selectedItems.map((i) => i.name)
          : analysis.ingredients,
        warnings: [...analysis.warnings, ...(liveEvaluation?.flags ?? [])].filter(
          (v, idx, arr) => arr.indexOf(v) === idx
        ),
      });
      resetAfterSave();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar la comida.');
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setAnalysis(null);
    setImageUri(null);
    setPreparedMedia(null);
    setLastError(null);
    setRefineNote('');
  };

  const handleRefineWithAddition = async () => {
    if (!analysis || !computedNutrients) return;
    const note = refineNote.trim();
    if (!note) {
      Alert.alert(
        'Indica qué añadir',
        'Escribe por ejemplo "+ 10g de mantequilla" o "con aceite de oliva y tomate".'
      );
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLastError(null);
    setRefining(true);
    setProgressText('Recalculando conjunto...');
    try {
      const currentServing = useGramsMode
        ? `${gramsInput || '100'} g`
        : multiplier === 1
        ? analysis.servingDescription
        : `${multiplier}x (${analysis.servingDescription})`;

      const updated = await refineFoodAnalysis({
        settings: aiSettings,
        baseName: analysis.name,
        baseServing: currentServing,
        baseNutrients: computedNutrients,
        additionNote: note,
        labReport: latestLabReport,
        targets,
        consumedToday: todayTotals,
        userProfile,
        savedFoods,
        signal: controller.signal,
        onStatus: setProgressText,
      });
      applyResult(updated);
      setRefineNote('');
    } catch (e) {
      handleAIError(e);
    } finally {
      setRefining(false);
    }
  };

  const todayKey = toDateKey();
  const yesterdayKey = shiftDateKey(todayKey, -1);

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}
      removeClippedSubviews={false}
      keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>
          Registrar o consultar comida
        </Text>

        {/* Selector Con Foto vs Escribir Texto vs Mis productos */}
        <View style={styles.methodRow}>
          <Pressable
            onPress={() => setInputMethod('photo')}
            style={[
              styles.methodBtn,
              {
                borderColor: inputMethod === 'photo' ? palette.primary : palette.border,
                backgroundColor:
                  inputMethod === 'photo' ? palette.primarySoft : palette.surfaceElevated,
              },
            ]}>
            <Ionicons
              name="camera-outline"
              size={16}
              color={inputMethod === 'photo' ? palette.primary : palette.textSecondary}
            />
            <Text
              style={[
                styles.methodText,
                { color: inputMethod === 'photo' ? palette.primary : palette.textSecondary },
              ]}>
              Foto
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setInputMethod('text')}
            style={[
              styles.methodBtn,
              {
                borderColor: inputMethod === 'text' ? palette.primary : palette.border,
                backgroundColor:
                  inputMethod === 'text' ? palette.primarySoft : palette.surfaceElevated,
              },
            ]}>
            <Ionicons
              name="create-outline"
              size={16}
              color={inputMethod === 'text' ? palette.primary : palette.textSecondary}
            />
            <Text
              style={[
                styles.methodText,
                { color: inputMethod === 'text' ? palette.primary : palette.textSecondary },
              ]}>
              Texto
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setInputMethod('products')}
            style={[
              styles.methodBtn,
              {
                borderColor: inputMethod === 'products' ? palette.primary : palette.border,
                backgroundColor:
                  inputMethod === 'products' ? palette.primarySoft : palette.surfaceElevated,
              },
            ]}>
            <Ionicons
              name="bookmark-outline"
              size={16}
              color={inputMethod === 'products' ? palette.primary : palette.textSecondary}
            />
            <Text
              style={[
                styles.methodText,
                { color: inputMethod === 'products' ? palette.primary : palette.textSecondary },
              ]}>
              Guardados{savedFoods.length > 0 ? ` (${savedFoods.length})` : ''}
            </Text>
          </Pressable>
        </View>

        {/* Día destino */}
        <View style={styles.dateRow}>
          <Text style={[styles.dateLabel, { color: palette.textSecondary }]}>Día:</Text>
          <Pressable
            onPress={() => setTargetDateKey(todayKey)}
            style={[
              styles.dateChip,
              {
                borderColor: targetDateKey === todayKey ? palette.primary : palette.border,
                backgroundColor:
                  targetDateKey === todayKey ? palette.primarySoft : palette.surfaceElevated,
              },
            ]}>
            <Text
              style={[
                styles.dateChipText,
                { color: targetDateKey === todayKey ? palette.primary : palette.textSecondary },
              ]}>
              Hoy
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTargetDateKey(yesterdayKey)}
            style={[
              styles.dateChip,
              {
                borderColor: targetDateKey === yesterdayKey ? palette.primary : palette.border,
                backgroundColor:
                  targetDateKey === yesterdayKey ? palette.primarySoft : palette.surfaceElevated,
              },
            ]}>
            <Text
              style={[
                styles.dateChipText,
                { color: targetDateKey === yesterdayKey ? palette.primary : palette.textSecondary },
              ]}>
              Ayer
            </Text>
          </Pressable>
          {targetDateKey !== todayKey && targetDateKey !== yesterdayKey && (
            <View
              style={[
                styles.dateChip,
                { borderColor: palette.primary, backgroundColor: palette.primarySoft },
              ]}>
              <Text style={[styles.dateChipText, { color: palette.primary }]}>
                {formatDateKeySpanish(targetDateKey)}
              </Text>
            </View>
          )}
        </View>

        {inputMethod === 'photo' ? (
          <>
            <View style={styles.modeRow}>
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'dish', label: 'Plato / Menú' },
                  { id: 'label', label: 'Etiqueta' },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => setMode(item.id)}
                  style={[
                    styles.modeBtn,
                    {
                      borderColor: mode === item.id ? palette.primary : palette.border,
                      backgroundColor:
                        mode === item.id ? palette.primarySoft : palette.surfaceElevated,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.modeText,
                      { color: mode === item.id ? palette.primary : palette.textSecondary },
                    ]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              value={photoNote}
              onChangeText={setPhotoNote}
              placeholder="Nota opcional (ej. a la plancha sin aceite, solo me comí la mitad)"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.noteInput,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />

            <View style={styles.captureRow}>
              <Pressable
                onPress={handleCamera}
                disabled={analyzing}
                style={[styles.capturePrimary, { backgroundColor: palette.primary }]}>
                <Ionicons name="camera" size={21} color={palette.primaryText} />
                <Text style={[styles.capturePrimaryText, { color: palette.primaryText }]}>
                  Hacer foto
                </Text>
              </Pressable>

              <Pressable
                onPress={handleGallery}
                disabled={analyzing}
                style={[
                  styles.captureSecondary,
                  { borderColor: palette.primary, backgroundColor: palette.surface },
                ]}>
                <Ionicons name="images-outline" size={21} color={palette.primary} />
                <Text style={[styles.captureSecondaryText, { color: palette.primary }]}>
                  Galería
                </Text>
              </Pressable>
            </View>
          </>
        ) : inputMethod === 'text' ? (
          <>
            <Text style={[styles.helperText, { color: palette.textSecondary }]}>
              Escribe un plato, menú o menciona tus productos guardados (la IA usará los datos
              exactos de tus etiquetas guardadas).
            </Text>
            {savedFoods.length > 0 && (
              <View style={styles.mentionWrap}>
                {savedFoods.slice(0, 6).map((prod) => (
                  <Pressable
                    key={prod.id}
                    onPress={() => handleMentionProduct(prod)}
                    style={[
                      styles.mentionChip,
                      { backgroundColor: palette.primarySoft, borderColor: '#CBE6D8' },
                    ]}>
                    <Ionicons name="add" size={13} color={palette.primary} />
                    <Text
                      style={[styles.mentionChipText, { color: palette.primary }]}
                      numberOfLines={1}>
                      {prod.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            <TextInput
              value={textDescription}
              onChangeText={setTextDescription}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              placeholder="Ej: 2 rebanadas de mis tostas integrales con aceite de oliva y tomate, o menú del día completo"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.textArea,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
            <Pressable
              onPress={runTextAnalysis}
              disabled={analyzing}
              style={[styles.capturePrimary, { backgroundColor: palette.primary, marginTop: 10 }]}>
              {analyzing ? (
                <ActivityIndicator size="small" color={palette.primaryText} />
              ) : (
                <>
                  <Ionicons name="sparkles" size={19} color={palette.primaryText} />
                  <Text style={[styles.capturePrimaryText, { color: palette.primaryText }]}>
                    Analizar descripción con IA
                  </Text>
                </>
              )}
            </Pressable>
          </>
        ) : (
          <SavedProductsPanel
            products={savedFoods}
            onUseProduct={handleUseSavedProduct}
            onEditProduct={editSavedProduct}
            onDeleteProduct={removeSavedProduct}
          />
        )}

        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor:
                  aiHealth.state === 'ok'
                    ? palette.green
                    : aiHealth.state === 'fallback' || aiHealth.state === 'saturated'
                    ? palette.amber
                    : aiHealth.state === 'error'
                    ? palette.red
                    : palette.primary,
              },
            ]}
          />
          <Text style={[styles.providerHint, { color: palette.textSecondary }]} numberOfLines={1}>
            {aiHealth.state === 'idle'
              ? `${aiSettings.provider === 'gemini' ? 'Gemini' : 'OpenRouter'} · ${
                  aiSettings.provider === 'gemini'
                    ? aiSettings.geminiModel
                    : aiSettings.openRouterModel
                } (respaldo automático activo)`
              : aiHealth.message}
          </Text>
        </View>
      </Card>

      {imageUri && (
        <Card style={{ padding: 10 }}>
          <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />
          {analyzing && (
            <View style={styles.analyzingOverlay}>
              <ActivityIndicator size="large" color={palette.primary} />
              <Text style={[styles.analyzingText, { color: palette.text }]}>{progressText}</Text>
              <Pressable
                onPress={handleCancelAnalysis}
                style={[styles.cancelBtn, { borderColor: palette.border }]}>
                <Text style={[styles.cancelBtnText, { color: palette.textSecondary }]}>
                  Cancelar
                </Text>
              </Pressable>
            </View>
          )}
        </Card>
      )}

      {!imageUri && analyzing && (
        <Card style={styles.analyzingOverlay}>
          <ActivityIndicator size="large" color={palette.primary} />
          <Text style={[styles.analyzingText, { color: palette.text }]}>{progressText}</Text>
          <Pressable
            onPress={handleCancelAnalysis}
            style={[styles.cancelBtn, { borderColor: palette.border }]}>
            <Text style={[styles.cancelBtnText, { color: palette.textSecondary }]}>Cancelar</Text>
          </Pressable>
        </Card>
      )}

      {lastError && !analyzing && (
        <Card style={{ backgroundColor: palette.redSoft, borderColor: '#F4C7C9' }}>
          <View style={styles.errorHeaderRow}>
            <Ionicons name="warning-outline" size={20} color={palette.red} />
            <Text style={[styles.errorTitle, { color: palette.red }]}>
              No se pudo completar el análisis
            </Text>
          </View>
          <Text style={[styles.errorBody, { color: palette.red }]}>{lastError}</Text>
          <View style={styles.footerActionsCompact}>
            <Pressable
              onPress={handleRetry}
              style={[styles.saveBtn, { backgroundColor: palette.primary }]}>
              <Text style={[styles.saveText, { color: palette.primaryText }]}>
                Reintentar análisis
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)/settings')}
              style={[
                styles.discardBtn,
                { borderColor: palette.red, backgroundColor: palette.surface },
              ]}>
              <Text style={[styles.discardText, { color: palette.red }]}>Ajustes IA</Text>
            </Pressable>
          </View>
        </Card>
      )}

      {analysis && computedNutrients && liveEvaluation && (
        <Card>
          <View style={styles.resultHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.tagsRow}>
                <View style={[styles.kindPill, { backgroundColor: palette.blueSoft }]}>
                  <Text style={[styles.kindText, { color: palette.blue }]}>
                    {hasBreakdown
                      ? `Menú (${analysis.items.length} alimentos)`
                      : analysis.kind === 'label'
                      ? 'Etiqueta nutricional'
                      : analysis.kind === 'text'
                      ? 'Descripción escrita'
                      : 'Plato elaborado'}
                  </Text>
                </View>
                <View style={[styles.kindPill, { backgroundColor: palette.surfaceElevated }]}>
                  <Text style={[styles.kindText, { color: palette.textSecondary }]}>
                    Confianza:{' '}
                    {analysis.confidence === 'high'
                      ? 'Alta'
                      : analysis.confidence === 'medium'
                      ? 'Media'
                      : 'Baja'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.foodTitle, { color: palette.text }]}>{analysis.name}</Text>
              {!!analysis.brand && (
                <Text style={[styles.brandText, { color: palette.textSecondary }]}>
                  {analysis.brand}
                </Text>
              )}
            </View>
            <VerdictBadge verdict={effectiveVerdict} />
          </View>

          <Text style={[styles.verdictReason, { color: palette.text }]}>
            {analysis.verdictReason}
          </Text>

          {/* Efecto específico sobre el colesterol */}
          <View
            style={[
              styles.cholBox,
              {
                backgroundColor:
                  analysis.cholesterolEffect === 'helps_lower'
                    ? palette.greenSoft
                    : analysis.cholesterolEffect === 'may_raise'
                    ? palette.redSoft
                    : palette.surfaceElevated,
              },
            ]}>
            <View style={styles.cholHeader}>
              <Ionicons
                name={
                  analysis.cholesterolEffect === 'helps_lower'
                    ? 'trending-down'
                    : analysis.cholesterolEffect === 'may_raise'
                    ? 'trending-up'
                    : analysis.cholesterolEffect === 'unknown'
                    ? 'help-circle-outline'
                    : 'remove-circle-outline'
                }
                size={17}
                color={
                  analysis.cholesterolEffect === 'helps_lower'
                    ? palette.green
                    : analysis.cholesterolEffect === 'may_raise'
                    ? palette.red
                    : palette.textSecondary
                }
              />
              <Text
                style={[
                  styles.cholTitle,
                  {
                    color:
                      analysis.cholesterolEffect === 'helps_lower'
                        ? palette.green
                        : analysis.cholesterolEffect === 'may_raise'
                        ? palette.red
                        : palette.text,
                  },
                ]}>
                {analysis.cholesterolEffect === 'helps_lower'
                  ? 'Ayuda a bajar el colesterol'
                  : analysis.cholesterolEffect === 'may_raise'
                  ? 'Puede subir el colesterol'
                  : analysis.cholesterolEffect === 'unknown'
                  ? 'Efecto en colesterol no evaluado'
                  : 'Efecto neutro en colesterol'}
              </Text>
            </View>
            <Text style={[styles.cholNote, { color: palette.textSecondary }]}>
              {analysis.cholesterolNote ||
                'Guardado desde el diario sin análisis específico de efecto sobre el colesterol.'}
            </Text>
          </View>

          <View style={[styles.tipBox, { backgroundColor: palette.primarySoft }]}>
            <Ionicons name="bulb-outline" size={18} color={palette.green} />
            <Text style={[styles.tipText, { color: palette.green }]}>
              {analysis.recommendation}
            </Text>
          </View>

          {/* Desglose en alimentos separados */}
          {hasBreakdown && (
            <View style={styles.breakdownSection}>
              <Text style={[styles.subTitle, { color: palette.text }]}>
                Alimentos desglosados ({selectedItems.length} de {analysis.items.length}{' '}
                seleccionados)
              </Text>
              <Text style={[styles.breakdownHint, { color: palette.textSecondary }]}>
                Toca cualquier alimento para incluirlo o quitarlo antes de guardar.
              </Text>
              {analysis.items.map((item, idx) => {
                const checked = selectedItemIndexes.includes(idx);
                return (
                  <Pressable
                    key={`${item.name}-${idx}`}
                    onPress={() => toggleItemSelection(idx)}
                    style={[
                      styles.breakdownRow,
                      {
                        backgroundColor: checked ? palette.surfaceElevated : palette.surface,
                        borderColor: checked ? palette.primary : palette.border,
                        opacity: checked ? 1 : 0.55,
                      },
                    ]}>
                    <Ionicons
                      name={checked ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={checked ? palette.primary : palette.textMuted}
                      style={{ marginTop: 1 }}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={styles.breakdownTop}>
                        <Text style={[styles.breakdownName, { color: palette.text }]}>
                          {item.name}
                        </Text>
                        <VerdictBadge verdict={item.verdict} compact />
                      </View>
                      <Text style={[styles.breakdownMeta, { color: palette.textMuted }]}>
                        {item.servingDescription}
                      </Text>
                      <Text style={[styles.breakdownMacros, { color: palette.textSecondary }]}>
                        Sat {item.nutrients.saturatedFatG}g · Azúcar {item.nutrients.sugarG}g
                        {item.nutrients.vitaminDMcg > 0
                          ? ` · Vit D ${item.nutrients.vitaminDMcg}µg`
                          : ''}{' '}
                        · {item.nutrients.calories} kcal
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* Ajuste de ración o gramos */}
          <View style={styles.portionBox}>
            <Text style={[styles.subTitle, { color: palette.text }]}>
              {useGramsMode ? 'Cantidad a consumir (gramos)' : 'Ajustar ración'}
            </Text>
            {useGramsMode ? (
              <View style={styles.gramsRow}>
                {LABEL_GRAM_PRESETS.map((g) => (
                  <Pressable
                    key={g}
                    onPress={() => setGramsInput(String(g))}
                    style={[
                      styles.chip,
                      {
                        borderColor: gramsInput === String(g) ? palette.primary : palette.border,
                        backgroundColor:
                          gramsInput === String(g) ? palette.primarySoft : palette.surfaceElevated,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.chipText,
                        { color: gramsInput === String(g) ? palette.primary : palette.textSecondary },
                      ]}>
                      {g} g
                    </Text>
                  </Pressable>
                ))}
                <TextInput
                  value={gramsInput}
                  onChangeText={setGramsInput}
                  keyboardType="decimal-pad"
                  style={[
                    styles.gramInput,
                    {
                      color: palette.text,
                      borderColor: palette.border,
                      backgroundColor: palette.surfaceElevated,
                    },
                  ]}
                />
              </View>
            ) : (
              <View style={styles.gramsRow}>
                {PORTION_MULTIPLIERS.map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setMultiplier(m)}
                    style={[
                      styles.chip,
                      {
                        borderColor: multiplier === m ? palette.primary : palette.border,
                        backgroundColor:
                          multiplier === m ? palette.primarySoft : palette.surfaceElevated,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.chipText,
                        { color: multiplier === m ? palette.primary : palette.textSecondary },
                      ]}>
                      {m}x
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {/* Añadir acompañante o ajustar sin repetir foto */}
          <View
            style={[
              styles.refineBox,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}>
            <Text style={[styles.subTitle, { color: palette.text, marginBottom: 4 }]}>
              ¿Añadir acompañante o ajustar?
            </Text>
            <Text style={[styles.breakdownHint, { color: palette.textSecondary }]}>
              Recalcula el conjunto antes de guardar (sin repetir la foto).
            </Text>
            <View style={styles.refineRow}>
              <TextInput
                value={refineNote}
                onChangeText={setRefineNote}
                placeholder="Ej: + 10g de mantequilla, o con aceite y tomate"
                placeholderTextColor={palette.textMuted}
                editable={!refining}
                style={[
                  styles.refineInput,
                  {
                    color: palette.text,
                    borderColor: palette.border,
                    backgroundColor: palette.surface,
                  },
                ]}
              />
              <Pressable
                onPress={handleRefineWithAddition}
                disabled={refining}
                style={[styles.refineBtn, { backgroundColor: palette.primary }]}>
                {refining ? (
                  <ActivityIndicator size="small" color={palette.primaryText} />
                ) : (
                  <Text style={[styles.refineBtnText, { color: palette.primaryText }]}>
                    Recalcular
                  </Text>
                )}
              </Pressable>
            </View>
          </View>

          {/* Nutrientes clave destacados */}
          <View style={styles.kpiRow}>
            <View
              style={[
                styles.kpiCard,
                {
                  backgroundColor:
                    liveEvaluation.satFatPct >= 45
                      ? palette.redSoft
                      : liveEvaluation.satFatPct >= 25
                      ? palette.amberSoft
                      : palette.greenSoft,
                },
              ]}>
              <Text
                style={[
                  styles.kpiLabel,
                  {
                    color:
                      liveEvaluation.satFatPct >= 45
                        ? palette.red
                        : liveEvaluation.satFatPct >= 25
                        ? palette.amber
                        : palette.green,
                  },
                ]}>
                Grasas saturadas
              </Text>
              <Text style={[styles.kpiValue, { color: palette.text }]}>
                {computedNutrients.saturatedFatG} g
              </Text>
              <Text style={[styles.kpiSub, { color: palette.textSecondary }]}>
                {liveEvaluation.satFatPct}% del límite diario
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                {
                  backgroundColor:
                    liveEvaluation.sugarPct >= 50
                      ? palette.redSoft
                      : liveEvaluation.sugarPct >= 25
                      ? palette.amberSoft
                      : palette.greenSoft,
                },
              ]}>
              <Text
                style={[
                  styles.kpiLabel,
                  {
                    color:
                      liveEvaluation.sugarPct >= 50
                        ? palette.red
                        : liveEvaluation.sugarPct >= 25
                        ? palette.amber
                        : palette.green,
                  },
                ]}>
                Azúcares añadidos
              </Text>
              <Text style={[styles.kpiValue, { color: palette.text }]}>
                {computedNutrients.addedSugarG} g
              </Text>
              <Text style={[styles.kpiSub, { color: palette.textSecondary }]}>
                {liveEvaluation.sugarPct}% del límite · Natural: {computedNutrients.naturalSugarG} g
              </Text>
            </View>
          </View>

          <View style={styles.detailsGrid}>
            <View style={styles.detailCell}>
              <Text style={[styles.detailLbl, { color: palette.textMuted }]}>Vitamina D</Text>
              <Text style={[styles.detailVal, { color: palette.lavender }]}>
                {computedNutrients.vitaminDMcg} µg
              </Text>
            </View>
            <View style={styles.detailCell}>
              <Text style={[styles.detailLbl, { color: palette.textMuted }]}>Fibra</Text>
              <Text style={[styles.detailVal, { color: palette.text }]}>
                {computedNutrients.fiberG} g
              </Text>
            </View>
            <View style={styles.detailCell}>
              <Text style={[styles.detailLbl, { color: palette.textMuted }]}>Calorías</Text>
              <Text style={[styles.detailVal, { color: palette.text }]}>
                {computedNutrients.calories} kcal
              </Text>
            </View>
            <View style={styles.detailCell}>
              <Text style={[styles.detailLbl, { color: palette.textMuted }]}>Grasas totales</Text>
              <Text style={[styles.detailVal, { color: palette.text }]}>
                {computedNutrients.totalFatG} g
              </Text>
            </View>
            <View style={styles.detailCell}>
              <Text style={[styles.detailLbl, { color: palette.textMuted }]}>Colesterol</Text>
              <Text style={[styles.detailVal, { color: palette.text }]}>
                {computedNutrients.cholesterolMg} mg
              </Text>
            </View>
            <View style={styles.detailCell}>
              <Text style={[styles.detailLbl, { color: palette.textMuted }]}>Proteínas</Text>
              <Text style={[styles.detailVal, { color: palette.text }]}>
                {computedNutrients.proteinG} g
              </Text>
            </View>
          </View>

          <DailyImpactPreview
            title={`Cómo quedaría tu día (${formatDateKeySpanish(targetDateKey)})`}
            current={todayTotals}
            addition={computedNutrients}
            targets={targets}
          />

          <Pressable
            onPress={handleSaveToLibrary}
            disabled={savedToLibrary}
            style={[
              styles.bookmarkBtn,
              {
                borderColor: savedToLibrary ? palette.green : palette.border,
                backgroundColor: savedToLibrary ? palette.greenSoft : palette.surfaceElevated,
              },
            ]}>
            <Ionicons
              name={savedToLibrary ? 'bookmark' : 'bookmark-outline'}
              size={16}
              color={savedToLibrary ? palette.green : palette.primary}
            />
            <Text
              style={[
                styles.bookmarkBtnText,
                { color: savedToLibrary ? palette.green : palette.primary },
              ]}>
              {savedToLibrary
                ? 'Guardado en Mis productos'
                : 'Guardar en Mis productos (para reutilizar sin foto)'}
            </Text>
          </Pressable>

          {(analysis.warnings.length > 0 || liveEvaluation.flags.length > 0) && (
            <View style={[styles.warningBox, { backgroundColor: palette.amberSoft }]}>
              {[...analysis.warnings, ...liveEvaluation.flags]
                .filter((v, idx, arr) => arr.indexOf(v) === idx)
                .map((w, idx) => (
                  <Text key={idx} style={[styles.warningText, { color: palette.amber }]}>
                    • {w}
                  </Text>
                ))}
            </View>
          )}

          {!hasBreakdown && analysis.ingredients.length > 0 && (
            <View style={{ marginTop: 10 }}>
              <Text style={[styles.subTitle, { color: palette.text }]}>
                Ingredientes detectados
              </Text>
              <Text style={[styles.ingredientsText, { color: palette.textSecondary }]}>
                {analysis.ingredients.join(', ')}
              </Text>
            </View>
          )}

          {hasBreakdown && selectedItems.length > 1 ? (
            <View style={{ marginTop: 18, gap: 10 }}>
              <Pressable
                onPress={handleSaveSeparateItems}
                disabled={saving}
                style={[styles.saveBtnFull, { backgroundColor: palette.primary }]}>
                {saving ? (
                  <ActivityIndicator size="small" color={palette.primaryText} />
                ) : (
                  <Text style={[styles.saveText, { color: palette.primaryText }]}>
                    Guardar por separado ({selectedItems.length}) en{' '}
                    {formatDateKeySpanish(targetDateKey)}
                  </Text>
                )}
              </Pressable>
              <View style={styles.footerActionsCompact}>
                <Pressable
                  onPress={handleSaveCombined}
                  disabled={saving}
                  style={[styles.discardBtn, { borderColor: palette.primary }]}>
                  <Text style={[styles.discardText, { color: palette.primary }]}>
                    Guardar junto
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleDiscard}
                  style={[styles.discardBtn, { borderColor: palette.border }]}>
                  <Text style={[styles.discardText, { color: palette.textSecondary }]}>
                    Solo consultar
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.footerActions}>
              <Pressable
                onPress={handleDiscard}
                style={[styles.discardBtn, { borderColor: palette.border }]}>
                <Text style={[styles.discardText, { color: palette.textSecondary }]}>
                  Solo consultar
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveCombined}
                disabled={saving}
                style={[styles.saveBtn, { backgroundColor: palette.primary }]}>
                {saving ? (
                  <ActivityIndicator size="small" color={palette.primaryText} />
                ) : (
                  <Text style={[styles.saveText, { color: palette.primaryText }]}>
                    Guardar ({formatDateKeySpanish(targetDateKey)})
                  </Text>
                )}
              </Pressable>
            </View>
          )}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, padding: 16, paddingBottom: 36 },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginBottom: 12, letterSpacing: -0.2 },
  helperText: { fontSize: 13, lineHeight: 19, marginBottom: 10 },
  methodRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  methodBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 8,
  },
  methodText: { fontSize: 12.5, fontWeight: '700' },
  mentionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  mentionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    maxWidth: '48%',
  },
  mentionChipText: { fontSize: 12, fontWeight: '600' },
  bookmarkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  bookmarkBtnText: { fontSize: 12.5, fontWeight: '700' },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  dateLabel: { fontSize: 13, fontWeight: '600' },
  dateChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  dateChipText: { fontSize: 12.5, fontWeight: '700', textTransform: 'capitalize' },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modeBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  modeText: { fontSize: 13, fontWeight: '700' },
  noteInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    marginBottom: 12,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 104,
  },
  captureRow: { flexDirection: 'row', gap: 10 },
  capturePrimary: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  capturePrimaryText: { fontSize: 15, fontWeight: '700' },
  captureSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  captureSecondaryText: { fontSize: 15, fontWeight: '700' },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  providerHint: { fontSize: 12, fontWeight: '500' },
  previewImage: { width: '100%', height: 220, borderRadius: 12 },
  analyzingOverlay: {
    paddingVertical: 18,
    alignItems: 'center',
    gap: 8,
  },
  analyzingText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  cancelBtn: {
    marginTop: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 7,
  },
  cancelBtnText: { fontSize: 13, fontWeight: '600' },
  cholBox: {
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  cholHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  cholTitle: { fontSize: 13.5, fontWeight: '700' },
  cholNote: { fontSize: 12.5, lineHeight: 18 },
  errorHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  errorTitle: { fontSize: 15, fontWeight: '700' },
  errorBody: { fontSize: 13, lineHeight: 19, marginBottom: 14 },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  kindPill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  kindText: { fontSize: 11, fontWeight: '700' },
  foodTitle: { fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  brandText: { fontSize: 13, marginTop: 2 },
  verdictReason: { fontSize: 14, lineHeight: 20, marginBottom: 12 },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  tipText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  breakdownSection: { marginBottom: 14 },
  breakdownHint: { fontSize: 12, marginBottom: 8 },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
    marginBottom: 8,
  },
  breakdownTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  breakdownName: { flex: 1, fontSize: 14.5, fontWeight: '700' },
  breakdownMeta: { fontSize: 12, marginTop: 2 },
  breakdownMacros: {
    fontSize: 12.5,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  portionBox: { marginBottom: 14 },
  subTitle: { fontSize: 14, fontWeight: '700', marginBottom: 6 },
  gramsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  gramInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    width: 72,
    fontSize: 13.5,
    textAlign: 'center',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  refineBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  refineRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  refineInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  refineBtn: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refineBtnText: { fontSize: 13, fontWeight: '700' },
  kpiRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  kpiCard: { flex: 1, borderRadius: 12, padding: 12 },
  kpiLabel: { fontSize: 12, fontWeight: '700' },
  kpiValue: {
    fontSize: 22,
    fontWeight: '800',
    marginVertical: 2,
    fontVariant: ['tabular-nums'],
  },
  kpiSub: { fontSize: 11.5, fontVariant: ['tabular-nums'] },
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
    marginBottom: 12,
  },
  detailCell: { width: '33.3%' },
  detailLbl: { fontSize: 11.5 },
  detailVal: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  warningBox: { borderRadius: 12, padding: 12, gap: 4 },
  warningText: { fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
  ingredientsText: { fontSize: 13, lineHeight: 19 },
  footerActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  footerActionsCompact: { flexDirection: 'row', gap: 10 },
  discardBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  discardText: { fontSize: 14, fontWeight: '700' },
  saveBtn: {
    flex: 1.3,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  saveBtnFull: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveText: { fontSize: 14, fontWeight: '700' },
});
