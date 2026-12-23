import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Card } from '@/src/components/Card';
import { LabEvolutionChart } from '@/src/components/LabEvolutionChart';
import { useFeedMe } from '@/src/context/FeedMeContext';
import { normalizeReportDate, toDateKey } from '@/src/domain/dates';
import {
  classifyBiomarker,
  computeBmi,
  estimateDailyCalories,
} from '@/src/domain/targetsEngine';
import { extractBloodReportFromFile } from '@/src/services/ai/aiClient';
import { readFileAsBase64, PreparedMedia } from '@/src/services/imagePrep';
import { useAppTheme } from '@/src/theme/colors';
import { BiologicalSex, ExtraLabMarker, LabReport } from '@/src/types/models';

const EXTRA_MARKER_PRESETS: Array<{ name: string; unit: string; defaultStatus: ExtraLabMarker['status'] }> = [
  { name: 'Ácido úrico', unit: 'mg/dL', defaultStatus: 'high' },
  { name: 'Ferritina', unit: 'ng/mL', defaultStatus: 'low' },
  { name: 'Vitamina B12', unit: 'pg/mL', defaultStatus: 'low' },
  { name: 'ALT (GPT)', unit: 'U/L', defaultStatus: 'high' },
];

function parseOptionalNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export default function LabsScreen() {
  const { palette } = useAppTheme();
  const {
    aiSettings,
    userProfile,
    updateUserProfile,
    labReports,
    targets,
    addLabReport,
    removeLabReport,
    updateTargets,
    recalculateAutoTargets,
  } = useFeedMe();

  // Perfil físico
  const [sex, setSex] = useState<BiologicalSex | null>(userProfile.sex);
  const [weightKg, setWeightKg] = useState(
    userProfile.weightKg !== null ? String(userProfile.weightKg) : ''
  );
  const [heightCm, setHeightCm] = useState(
    userProfile.heightCm !== null ? String(userProfile.heightCm) : ''
  );
  const [age, setAge] = useState(userProfile.age !== null ? String(userProfile.age) : '');
  const [shareProfileWithAI, setShareProfileWithAI] = useState(userProfile.shareWithAI !== false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [reportDate, setReportDate] = useState(() => toDateKey());
  const [totalCholesterol, setTotalCholesterol] = useState('');
  const [ldl, setLdl] = useState('');
  const [hdl, setHdl] = useState('');
  const [triglycerides, setTriglycerides] = useState('');
  const [glucose, setGlucose] = useState('');
  const [hba1c, setHba1c] = useState('');
  const [vitaminD, setVitaminD] = useState('');
  const [extraMarkers, setExtraMarkers] = useState<ExtraLabMarker[]>([]);
  const [extraName, setExtraName] = useState('');
  const [extraValue, setExtraValue] = useState('');
  const [extraUnit, setExtraUnit] = useState('mg/dL');
  const [extraStatus, setExtraStatus] = useState<ExtraLabMarker['status']>('high');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setSex(userProfile.sex);
    setWeightKg(userProfile.weightKg !== null ? String(userProfile.weightKg) : '');
    setHeightCm(userProfile.heightCm !== null ? String(userProfile.heightCm) : '');
    setAge(userProfile.age !== null ? String(userProfile.age) : '');
    setShareProfileWithAI(userProfile.shareWithAI !== false);
  }, [
    userProfile.sex,
    userProfile.weightKg,
    userProfile.heightCm,
    userProfile.age,
    userProfile.shareWithAI,
  ]);

  const [extracting, setExtracting] = useState(false);
  const [lastLabMedia, setLastLabMedia] = useState<PreparedMedia | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [pendingExtractedDate, setPendingExtractedDate] = useState<string | null>(null);
  const [savingReport, setSavingReport] = useState(false);

  const [editingTargets, setEditingTargets] = useState(false);
  const [tSatFat, setTSatFat] = useState(String(targets.maxSaturatedFatG));
  const [tSugar, setTSugar] = useState(String(targets.maxSugarG));
  const [tFiber, setTFiber] = useState(String(targets.minFiberG));
  const [tVitD, setTVitD] = useState(String(targets.minVitaminDMcg));
  const [tChol, setTChol] = useState(String(targets.maxCholesterolMg));
  const [tSodium, setTSodium] = useState(String(targets.maxSodiumMg));
  const [tCalories, setTCalories] = useState(String(targets.targetCalories));

  useEffect(() => {
    setTSatFat(String(targets.maxSaturatedFatG));
    setTSugar(String(targets.maxSugarG));
    setTFiber(String(targets.minFiberG));
    setTVitD(String(targets.minVitaminDMcg));
    setTChol(String(targets.maxCholesterolMg));
    setTSodium(String(targets.maxSodiumMg));
    setTCalories(String(targets.targetCalories));
  }, [targets]);

  const extractFromPrepared = async (prepared: PreparedMedia) => {
    setExtracting(true);
    setExtractError(null);
    try {
      const extracted = await extractBloodReportFromFile({
        settings: aiSettings,
        base64: prepared.base64,
        mimeType: prepared.mimeType,
      });

      const extractedDate = normalizeReportDate(extracted.reportDate) ?? toDateKey();
      setReportDate(extractedDate);
      setTotalCholesterol(
        extracted.totalCholesterol !== null ? String(extracted.totalCholesterol) : ''
      );
      setLdl(extracted.ldl !== null ? String(extracted.ldl) : '');
      setHdl(extracted.hdl !== null ? String(extracted.hdl) : '');
      setTriglycerides(extracted.triglycerides !== null ? String(extracted.triglycerides) : '');
      setGlucose(extracted.glucose !== null ? String(extracted.glucose) : '');
      setHba1c(extracted.hba1c !== null ? String(extracted.hba1c) : '');
      setVitaminD(extracted.vitaminD !== null ? String(extracted.vitaminD) : '');
      setExtraMarkers(extracted.extraMarkers ?? []);
      setNotes(extracted.notes || '');
      setPendingExtractedDate(extractedDate);

      const extractedPayload = {
        ...extracted,
        reportDate: extractedDate,
      };

      Alert.alert(
        'Datos extraídos',
        `Se han leído los parámetros del informe (${extractedDate}). ¿Quieres guardarlo ya en tu historial y gráfica o revisarlo primero?`,
        [
          { text: 'Revisar primero', style: 'cancel' },
          {
            text: 'Guardar ahora',
            onPress: () => {
              void persistReport(extractedPayload);
            },
          },
        ]
      );
    } catch (e) {
      setExtractError(
        e instanceof Error
          ? e.message
          : 'No se pudo leer el informe. Pulsa Reintentar o introdúcelo a mano.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const runExtraction = async (uri: string, mimeType: string) => {
    setExtracting(true);
    setExtractError(null);
    try {
      const prepared = await readFileAsBase64(uri, mimeType);
      setLastLabMedia(prepared);
      await extractFromPrepared(prepared);
    } catch (e) {
      setExtractError(
        e instanceof Error
          ? e.message
          : 'No se pudo preparar el archivo. Inténtalo de nuevo.'
      );
      setExtracting(false);
    }
  };

  const handlePickCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso denegado', 'Necesitamos acceso a la cámara para fotografiar la analítica.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.9 });
    if (!res.canceled && res.assets[0]) {
      await runExtraction(res.assets[0].uri, res.assets[0].mimeType || 'image/jpeg');
    }
  };

  const handlePickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso denegado', 'Necesitamos acceso a tu galería.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });
    if (!res.canceled && res.assets[0]) {
      await runExtraction(res.assets[0].uri, res.assets[0].mimeType || 'image/jpeg');
    }
  };

  const handlePickPdf = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/*'],
      copyToCacheDirectory: true,
    });
    if (!res.canceled && res.assets[0]) {
      await runExtraction(res.assets[0].uri, res.assets[0].mimeType || 'application/pdf');
    }
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateUserProfile(
        {
          sex,
          weightKg: parseOptionalNumber(weightKg),
          heightCm: parseOptionalNumber(heightCm),
          age: parseOptionalNumber(age),
          shareWithAI: shareProfileWithAI,
        },
        true
      );
      Alert.alert(
        'Perfil guardado',
        shareProfileWithAI
          ? 'Tus datos físicos se guardan en local y se usarán en tus calorías diarias, rangos de analítica y recomendaciones de la IA.'
          : 'Tus datos físicos se guardan solo en local (IMC, calorías y rangos de analítica) sin enviarse a la IA.'
      );
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar el perfil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddExtraMarker = () => {
    const val = parseOptionalNumber(extraValue);
    if (!extraName.trim() || val === null) {
      Alert.alert('Faltan datos', 'Indica el nombre y el valor numérico del parámetro.');
      return;
    }
    setExtraMarkers((prev) => [
      ...prev,
      {
        name: extraName.trim(),
        value: val,
        unit: extraUnit.trim(),
        status: extraStatus,
        dietaryNote: '',
      },
    ]);
    setExtraName('');
    setExtraValue('');
  };

  const persistReport = async (parsed: {
    reportDate: string;
    totalCholesterol: number | null;
    ldl: number | null;
    hdl: number | null;
    triglycerides: number | null;
    glucose: number | null;
    hba1c: number | null;
    vitaminD: number | null;
    extraMarkers: ExtraLabMarker[];
    notes: string;
  }) => {
    const hasAnyValue =
      parsed.totalCholesterol !== null ||
      parsed.ldl !== null ||
      parsed.hdl !== null ||
      parsed.triglycerides !== null ||
      parsed.glucose !== null ||
      parsed.hba1c !== null ||
      parsed.vitaminD !== null ||
      parsed.extraMarkers.length > 0;

    if (!hasAnyValue) {
      Alert.alert('Sin valores', 'Introduce al menos un parámetro de tu analítica antes de guardar.');
      return;
    }

    const currentNewestDate = labReports[0]?.reportDate ?? null;
    const isHistorical =
      currentNewestDate !== null && parsed.reportDate.localeCompare(currentNewestDate) < 0;

    setSavingReport(true);
    try {
      await addLabReport(parsed, true);
      setReportDate(toDateKey());
      setTotalCholesterol('');
      setLdl('');
      setHdl('');
      setTriglycerides('');
      setGlucose('');
      setHba1c('');
      setVitaminD('');
      setExtraMarkers([]);
      setNotes('');
      setPendingExtractedDate(null);
      Alert.alert(
        isHistorical ? 'Analítica histórica guardada' : 'Analítica guardada',
        isHistorical
          ? `Se ha añadido el informe del ${parsed.reportDate} a tu historial y gráfica de evolución. Tus objetivos diarios siguen ajustados a tu analítica más reciente (${currentNewestDate}).`
          : 'Tus objetivos diarios se han actualizado según tu analítica más reciente.'
      );
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar el informe.');
    } finally {
      setSavingReport(false);
    }
  };

  const handleSaveReport = async () => {
    const normalizedDate = normalizeReportDate(reportDate);
    if (!normalizedDate) {
      Alert.alert(
        'Fecha no válida',
        'Usa el formato AAAA-MM-DD o DD/MM/AAAA (por ejemplo 2024-03-15 o 15/03/2024).'
      );
      return;
    }
    await persistReport({
      reportDate: normalizedDate,
      totalCholesterol: parseOptionalNumber(totalCholesterol),
      ldl: parseOptionalNumber(ldl),
      hdl: parseOptionalNumber(hdl),
      triglycerides: parseOptionalNumber(triglycerides),
      glucose: parseOptionalNumber(glucose),
      hba1c: parseOptionalNumber(hba1c),
      vitaminD: parseOptionalNumber(vitaminD),
      extraMarkers,
      notes: notes.trim(),
    });
  };

  const handleSaveManualTargets = async () => {
    await updateTargets({
      ...targets,
      maxSaturatedFatG: parseOptionalNumber(tSatFat) ?? targets.maxSaturatedFatG,
      maxSugarG: parseOptionalNumber(tSugar) ?? targets.maxSugarG,
      minFiberG: parseOptionalNumber(tFiber) ?? targets.minFiberG,
      minVitaminDMcg: parseOptionalNumber(tVitD) ?? targets.minVitaminDMcg,
      maxCholesterolMg: parseOptionalNumber(tChol) ?? targets.maxCholesterolMg,
      maxSodiumMg: parseOptionalNumber(tSodium) ?? targets.maxSodiumMg,
      targetCalories: parseOptionalNumber(tCalories) ?? targets.targetCalories,
      source: 'manual',
      rationale: ['Objetivos ajustados manualmente por ti.'],
    });
    setEditingTargets(false);
  };

  const handleDeleteReport = (report: LabReport) => {
    Alert.alert('Eliminar informe', `¿Eliminar el análisis del ${report.reportDate}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => removeLabReport(report.id),
      },
    ]);
  };

  const renderBiomarkerPill = (
    label: string,
    key: 'totalCholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'glucose' | 'hba1c' | 'vitaminD',
    value: number | null,
    unit: string
  ) => {
    if (value === null) return null;
    const status = classifyBiomarker(key, value, userProfile.sex);
    const colors =
      status === 'optimal'
        ? { bg: palette.greenSoft, fg: palette.green }
        : status === 'borderline'
        ? { bg: palette.amberSoft, fg: palette.amber }
        : { bg: palette.redSoft, fg: palette.red };

    return (
      <View key={key} style={[styles.markerPill, { backgroundColor: colors.bg }]}>
        <Text style={[styles.markerLabel, { color: colors.fg }]}>{label}</Text>
        <Text style={[styles.markerValue, { color: colors.fg }]}>
          {value} {unit}
        </Text>
      </View>
    );
  };

  const previewProfile = {
    sex,
    weightKg: parseOptionalNumber(weightKg),
    heightCm: parseOptionalNumber(heightCm),
    age: parseOptionalNumber(age),
  };
  const liveBmi = computeBmi(previewProfile);
  const liveKcal = estimateDailyCalories(previewProfile);

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}>
      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Tu perfil físico</Text>
        <Text style={[styles.helperText, { color: palette.textSecondary }]}>
          Ayuda a ajustar tus calorías diarias, rangos de analítica (como HDL) y raciones del
          nutricionista IA.
        </Text>

        <View style={styles.sexRow}>
          {(
            [
              { id: 'male', label: 'Hombre' },
              { id: 'female', label: 'Mujer' },
            ] as const
          ).map((opt) => (
            <Pressable
              key={opt.id}
              onPress={() => setSex(opt.id)}
              style={[
                styles.sexBtn,
                {
                  borderColor: sex === opt.id ? palette.primary : palette.border,
                  backgroundColor: sex === opt.id ? palette.primarySoft : palette.surfaceElevated,
                },
              ]}>
              <Text
                style={[
                  styles.sexBtnText,
                  { color: sex === opt.id ? palette.primary : palette.textSecondary },
                ]}>
                {opt.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.gridRow}>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Peso (kg)</Text>
            <TextInput
              value={weightKg}
              onChangeText={setWeightKg}
              keyboardType="decimal-pad"
              placeholder="Ej. 76"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Altura (cm)</Text>
            <TextInput
              value={heightCm}
              onChangeText={setHeightCm}
              keyboardType="number-pad"
              placeholder="Ej. 176"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Edad (opc.)</Text>
            <TextInput
              value={age}
              onChangeText={setAge}
              keyboardType="number-pad"
              placeholder="Ej. 42"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
        </View>

        {liveBmi && (
          <View style={[styles.bmiStrip, { backgroundColor: palette.primarySoft }]}>
            <Text style={[styles.bmiText, { color: palette.green }]}>
              IMC {liveBmi.value} ({liveBmi.label})
              {liveKcal ? ` · Referencia ~${liveKcal} kcal/día` : ''}
            </Text>
          </View>
        )}

        <Pressable
          onPress={() => setShareProfileWithAI((v) => !v)}
          style={[
            styles.bmiStrip,
            {
              backgroundColor: palette.surfaceElevated,
              borderWidth: 1,
              borderColor: palette.border,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            },
          ]}>
          <Ionicons
            name={shareProfileWithAI ? 'checkbox' : 'square-outline'}
            size={18}
            color={shareProfileWithAI ? palette.primary : palette.textMuted}
          />
          <Text style={[styles.helperText, { color: palette.textSecondary, marginBottom: 0, flex: 1 }]}>
            Compartir perfil físico con la IA (Escanear y Asesor) para personalizar respuestas
          </Text>
        </Pressable>

        <Pressable
          onPress={handleSaveProfile}
          disabled={savingProfile}
          style={[styles.primaryBtn, { backgroundColor: palette.primary }]}>
          {savingProfile ? (
            <ActivityIndicator size="small" color={palette.primaryText} />
          ) : (
            <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
              Guardar perfil físico
            </Text>
          )}
        </Pressable>
      </Card>

      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>
          Importar informe de sangre con IA
        </Text>
        <Text style={[styles.helperText, { color: palette.textSecondary }]}>
          Haz una foto o sube el PDF de tu analítica actual o de años anteriores. La IA rellenará la
          fecha y los parámetros para que los revises antes de guardar.
        </Text>

        {extracting ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={palette.primary} />
            <Text style={[styles.loadingText, { color: palette.primary }]}>
              Extrayendo parámetros del informe...
            </Text>
          </View>
        ) : (
          <View style={styles.importRow}>
            <Pressable
              onPress={handlePickCamera}
              style={[styles.importBtn, { backgroundColor: palette.primarySoft }]}>
              <Ionicons name="camera-outline" size={20} color={palette.primary} />
              <Text style={[styles.importBtnText, { color: palette.primary }]}>Foto</Text>
            </Pressable>
            <Pressable
              onPress={handlePickGallery}
              style={[styles.importBtn, { backgroundColor: palette.primarySoft }]}>
              <Ionicons name="images-outline" size={20} color={palette.primary} />
              <Text style={[styles.importBtnText, { color: palette.primary }]}>Galería</Text>
            </Pressable>
            <Pressable
              onPress={handlePickPdf}
              style={[styles.importBtn, { backgroundColor: palette.primarySoft }]}>
              <Ionicons name="document-text-outline" size={20} color={palette.primary} />
              <Text style={[styles.importBtnText, { color: palette.primary }]}>PDF</Text>
            </Pressable>
          </View>
        )}

        {pendingExtractedDate && !extracting && (
          <View
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 12,
              backgroundColor: palette.greenSoft,
            }}>
            <Text style={{ color: palette.green, fontSize: 12.5, lineHeight: 18, fontWeight: '600', marginBottom: 8 }}>
              Informe extraído ({pendingExtractedDate}) pendiente de guardar en tu historial y gráfica.
            </Text>
            <Pressable
              onPress={handleSaveReport}
              disabled={savingReport}
              style={[styles.primaryBtn, { backgroundColor: palette.primary, marginTop: 0 }]}>
              {savingReport ? (
                <ActivityIndicator size="small" color={palette.primaryText} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
                  Guardar informe ahora
                </Text>
              )}
            </Pressable>
          </View>
        )}

        {extractError && !extracting && (
          <View
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 12,
              backgroundColor: palette.redSoft,
            }}>
            <Text style={{ color: palette.red, fontSize: 12.5, lineHeight: 18, marginBottom: 10 }}>
              {extractError}
            </Text>
            {lastLabMedia && (
              <Pressable
                onPress={() => extractFromPrepared(lastLabMedia)}
                style={[styles.primaryBtn, { backgroundColor: palette.primary, marginTop: 0 }]}>
                <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
                  Reintentar lectura
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </Card>

      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Parámetros de analítica</Text>

        <View style={styles.gridRow}>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Fecha (AAAA-MM-DD)</Text>
            <TextInput
              value={reportDate}
              onChangeText={setReportDate}
              placeholder="2026-12-10"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              Colesterol total (mg/dL)
            </Text>
            <TextInput
              value={totalCholesterol}
              onChangeText={setTotalCholesterol}
              keyboardType="decimal-pad"
              placeholder="Ej. 220"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.gridRow}>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>LDL (mg/dL)</Text>
            <TextInput
              value={ldl}
              onChangeText={setLdl}
              keyboardType="decimal-pad"
              placeholder="Ej. 145"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>HDL (mg/dL)</Text>
            <TextInput
              value={hdl}
              onChangeText={setHdl}
              keyboardType="decimal-pad"
              placeholder="Ej. 52"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.gridRow}>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              Triglicéridos (mg/dL)
            </Text>
            <TextInput
              value={triglycerides}
              onChangeText={setTriglycerides}
              keyboardType="decimal-pad"
              placeholder="Ej. 165"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Glucosa (mg/dL)</Text>
            <TextInput
              value={glucose}
              onChangeText={setGlucose}
              keyboardType="decimal-pad"
              placeholder="Ej. 96"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.gridRow}>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>HbA1c (%)</Text>
            <TextInput
              value={hba1c}
              onChangeText={setHba1c}
              keyboardType="decimal-pad"
              placeholder="Ej. 5.5"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
          <View style={styles.gridItem}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              Vitamina D (ng/mL)
            </Text>
            <TextInput
              value={vitaminD}
              onChangeText={setVitaminD}
              keyboardType="decimal-pad"
              placeholder="Ej. 18"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                },
              ]}
            />
          </View>
        </View>

        <View style={{ marginBottom: 10 }}>
          <Text style={[styles.label, { color: palette.textSecondary }]}>
            Otros parámetros relevantes o alterados (opcional)
          </Text>
          <View style={styles.presetWrap}>
            {EXTRA_MARKER_PRESETS.map((p) => (
              <Pressable
                key={p.name}
                onPress={() => {
                  setExtraName(p.name);
                  setExtraUnit(p.unit);
                  setExtraStatus(p.defaultStatus);
                }}
                style={[
                  styles.presetChip,
                  { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                ]}>
                <Text style={[styles.presetChipText, { color: palette.textSecondary }]}>
                  + {p.name}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.gridRow}>
            <View style={{ flex: 1.4 }}>
              <TextInput
                value={extraName}
                onChangeText={setExtraName}
                placeholder="Parámetro (ej. Ácido úrico)"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  {
                    color: palette.text,
                    borderColor: palette.border,
                    backgroundColor: palette.surfaceElevated,
                  },
                ]}
              />
            </View>
            <View style={{ flex: 0.8 }}>
              <TextInput
                value={extraValue}
                onChangeText={setExtraValue}
                keyboardType="decimal-pad"
                placeholder="Valor"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  {
                    color: palette.text,
                    borderColor: palette.border,
                    backgroundColor: palette.surfaceElevated,
                  },
                ]}
              />
            </View>
            <View style={{ flex: 0.8 }}>
              <TextInput
                value={extraUnit}
                onChangeText={setExtraUnit}
                placeholder="Unidad"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  {
                    color: palette.text,
                    borderColor: palette.border,
                    backgroundColor: palette.surfaceElevated,
                  },
                ]}
              />
            </View>
          </View>

          <View style={styles.extraStatusRow}>
            {(
              [
                { id: 'low', label: 'Bajo' },
                { id: 'normal', label: 'Normal' },
                { id: 'high', label: 'Alto' },
              ] as const
            ).map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setExtraStatus(s.id)}
                style={[
                  styles.extraStatusBtn,
                  {
                    borderColor: extraStatus === s.id ? palette.primary : palette.border,
                    backgroundColor:
                      extraStatus === s.id ? palette.primarySoft : palette.surfaceElevated,
                  },
                ]}>
                <Text
                  style={[
                    styles.extraStatusText,
                    { color: extraStatus === s.id ? palette.primary : palette.textSecondary },
                  ]}>
                  {s.label}
                </Text>
              </Pressable>
            ))}
            <Pressable
              onPress={handleAddExtraMarker}
              style={[styles.addMarkerBtn, { backgroundColor: palette.primarySoft }]}>
              <Text style={[styles.addMarkerText, { color: palette.primary }]}>Añadir</Text>
            </Pressable>
          </View>

          {extraMarkers.length > 0 && (
            <View style={styles.pillsWrap}>
              {extraMarkers.map((m, idx) => (
                <Pressable
                  key={`${m.name}-${idx}`}
                  onPress={() =>
                    setExtraMarkers((prev) => prev.filter((_, i) => i !== idx))
                  }
                  style={[
                    styles.markerPill,
                    {
                      backgroundColor:
                        m.status === 'high' || m.status === 'low'
                          ? palette.amberSoft
                          : palette.greenSoft,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.markerValue,
                      {
                        color:
                          m.status === 'high' || m.status === 'low'
                            ? palette.amber
                            : palette.green,
                      },
                    ]}>
                    {m.name}: {m.value} {m.unit} ({m.status === 'high' ? 'alto' : m.status === 'low' ? 'bajo' : 'ok'})
                  </Text>
                  <Ionicons name="close" size={13} color={palette.textSecondary} />
                </Pressable>
              ))}
            </View>
          )}
        </View>

        <View style={{ marginBottom: 10 }}>
          <Text style={[styles.label, { color: palette.textSecondary }]}>Notas</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Opcional (ej. vitamina D baja, control trimestral)"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              {
                color: palette.text,
                borderColor: palette.border,
                backgroundColor: palette.surfaceElevated,
              },
            ]}
          />
        </View>

        <Pressable
          onPress={handleSaveReport}
          disabled={savingReport}
          style={[styles.primaryBtn, { backgroundColor: palette.primary }]}>
          {savingReport ? (
            <ActivityIndicator size="small" color={palette.primaryText} />
          ) : (
            <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
              {(() => {
                const norm = normalizeReportDate(reportDate);
                const newest = labReports[0]?.reportDate;
                if (norm && newest && norm.localeCompare(newest) < 0) {
                  return `Guardar analítica histórica (${norm})`;
                }
                return 'Guardar informe y actualizar objetivos';
              })()}
            </Text>
          )}
        </Pressable>
      </Card>

      <Card>
        <View style={styles.titleRow}>
          <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 0 }]}>
            Tus objetivos diarios
          </Text>
          <Pressable onPress={() => setEditingTargets((prev) => !prev)}>
            <Text style={[styles.linkText, { color: palette.primary }]}>
              {editingTargets ? 'Cancelar' : 'Editar'}
            </Text>
          </Pressable>
        </View>

        {!editingTargets ? (
          <>
            <View style={styles.targetGrid}>
              <View style={[styles.targetTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.targetVal, { color: palette.text }]}>
                  ≤ {targets.maxSaturatedFatG} g
                </Text>
                <Text style={[styles.targetLbl, { color: palette.textSecondary }]}>
                  Grasas saturadas
                </Text>
              </View>
              <View style={[styles.targetTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.targetVal, { color: palette.text }]}>
                  ≤ {targets.maxSugarG} g
                </Text>
                <Text style={[styles.targetLbl, { color: palette.textSecondary }]}>Azúcares</Text>
              </View>
              <View style={[styles.targetTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.targetVal, { color: palette.text }]}>
                  ≥ {targets.minFiberG} g
                </Text>
                <Text style={[styles.targetLbl, { color: palette.textSecondary }]}>Fibra</Text>
              </View>
              <View style={[styles.targetTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.targetVal, { color: palette.text }]}>
                  ≤ {targets.maxCholesterolMg} mg
                </Text>
                <Text style={[styles.targetLbl, { color: palette.textSecondary }]}>Colesterol</Text>
              </View>
              <View style={[styles.targetTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.targetVal, { color: palette.text }]}>
                  ≥ {targets.minVitaminDMcg} µg
                </Text>
                <Text style={[styles.targetLbl, { color: palette.textSecondary }]}>Vitamina D</Text>
              </View>
              <View style={[styles.targetTile, { backgroundColor: palette.surfaceElevated }]}>
                <Text style={[styles.targetVal, { color: palette.text }]}>
                  {targets.targetCalories} kcal
                </Text>
                <Text style={[styles.targetLbl, { color: palette.textSecondary }]}>Calorías</Text>
              </View>
            </View>

            {targets.rationale.map((line, idx) => (
              <Text key={idx} style={[styles.rationaleText, { color: palette.textSecondary }]}>
                • {line}
              </Text>
            ))}

            {targets.source === 'manual' && (
              <Pressable onPress={recalculateAutoTargets} style={styles.recalcBtn}>
                <Text style={[styles.linkText, { color: palette.primary }]}>
                  Restaurar cálculo automático según analítica
                </Text>
              </Pressable>
            )}
          </>
        ) : (
          <View style={{ marginTop: 12 }}>
            <View style={styles.gridRow}>
              <View style={styles.gridItem}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  Máx. grasas sat. (g)
                </Text>
                <TextInput
                  value={tSatFat}
                  onChangeText={setTSatFat}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      borderColor: palette.border,
                      backgroundColor: palette.surfaceElevated,
                    },
                  ]}
                />
              </View>
              <View style={styles.gridItem}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  Máx. azúcares (g)
                </Text>
                <TextInput
                  value={tSugar}
                  onChangeText={setTSugar}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      borderColor: palette.border,
                      backgroundColor: palette.surfaceElevated,
                    },
                  ]}
                />
              </View>
            </View>
            <View style={styles.gridRow}>
              <View style={styles.gridItem}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  Mín. fibra (g)
                </Text>
                <TextInput
                  value={tFiber}
                  onChangeText={setTFiber}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      borderColor: palette.border,
                      backgroundColor: palette.surfaceElevated,
                    },
                  ]}
                />
              </View>
              <View style={styles.gridItem}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  Máx. colesterol (mg)
                </Text>
                <TextInput
                  value={tChol}
                  onChangeText={setTChol}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      borderColor: palette.border,
                      backgroundColor: palette.surfaceElevated,
                    },
                  ]}
                />
              </View>
            </View>
            <View style={styles.gridRow}>
              <View style={styles.gridItem}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  Máx. sodio (mg)
                </Text>
                <TextInput
                  value={tSodium}
                  onChangeText={setTSodium}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      borderColor: palette.border,
                      backgroundColor: palette.surfaceElevated,
                    },
                  ]}
                />
              </View>
              <View style={styles.gridItem}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  Calorías objetivo
                </Text>
                <TextInput
                  value={tCalories}
                  onChangeText={setTCalories}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      borderColor: palette.border,
                      backgroundColor: palette.surfaceElevated,
                    },
                  ]}
                />
              </View>
            </View>
            <View style={{ marginBottom: 10 }}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>
                Mín. Vitamina D (µg/día)
              </Text>
              <TextInput
                value={tVitD}
                onChangeText={setTVitD}
                keyboardType="decimal-pad"
                style={[
                  styles.input,
                  {
                    color: palette.text,
                    borderColor: palette.border,
                    backgroundColor: palette.surfaceElevated,
                  },
                ]}
              />
            </View>
            <Pressable
              onPress={handleSaveManualTargets}
              style={[styles.primaryBtn, { backgroundColor: palette.primary }]}>
              <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
                Guardar objetivos manuales
              </Text>
            </Pressable>
          </View>
        )}
      </Card>

      {labReports.length > 0 && (
        <Card>
          <LabEvolutionChart reports={labReports} sex={userProfile.sex} />
        </Card>
      )}

      {labReports.length > 0 && (
        <Card>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            Historial de analíticas ({labReports.length})
          </Text>
          {labReports.map((report, index) => (
            <View
              key={report.id}
              style={[styles.historyItem, { borderTopColor: palette.border }]}>
              <View style={styles.titleRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={[styles.historyDate, { color: palette.text }]}>
                    {report.reportDate}
                  </Text>
                  {index === 0 && (
                    <View
                      style={{
                        backgroundColor: palette.greenSoft,
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                        borderRadius: 999,
                      }}>
                      <Text style={{ color: palette.green, fontSize: 11, fontWeight: '700' }}>
                        Más reciente · Activa
                      </Text>
                    </View>
                  )}
                </View>
                <Pressable onPress={() => handleDeleteReport(report)}>
                  <Ionicons name="trash-outline" size={18} color={palette.textMuted} />
                </Pressable>
              </View>
              <View style={styles.pillsWrap}>
                {renderBiomarkerPill('Col. Total', 'totalCholesterol', report.totalCholesterol, 'mg/dL')}
                {renderBiomarkerPill('LDL', 'ldl', report.ldl, 'mg/dL')}
                {renderBiomarkerPill('HDL', 'hdl', report.hdl, 'mg/dL')}
                {renderBiomarkerPill('Triglic.', 'triglycerides', report.triglycerides, 'mg/dL')}
                {renderBiomarkerPill('Glucosa', 'glucose', report.glucose, 'mg/dL')}
                {renderBiomarkerPill('HbA1c', 'hba1c', report.hba1c, '%')}
                {renderBiomarkerPill('Vit. D', 'vitaminD', report.vitaminD, 'ng/mL')}
                {(report.extraMarkers ?? []).map((m, idx) => (
                  <View
                    key={`${m.name}-${idx}`}
                    style={[
                      styles.markerPill,
                      {
                        backgroundColor:
                          m.status === 'high' || m.status === 'low'
                            ? palette.amberSoft
                            : palette.greenSoft,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.markerLabel,
                        {
                          color:
                            m.status === 'high' || m.status === 'low'
                              ? palette.amber
                              : palette.green,
                        },
                      ]}>
                      {m.name}
                    </Text>
                    <Text
                      style={[
                        styles.markerValue,
                        {
                          color:
                            m.status === 'high' || m.status === 'low'
                              ? palette.amber
                              : palette.green,
                        },
                      ]}>
                      {m.value} {m.unit}
                    </Text>
                  </View>
                ))}
              </View>
              {!!report.notes && (
                <Text style={[styles.notesText, { color: palette.textSecondary }]}>
                  {report.notes}
                </Text>
              )}
            </View>
          ))}
        </Card>
      )}

      <Text style={[styles.disclaimer, { color: palette.textMuted }]}>
        Aviso: los objetivos diarios son orientativos para apoyar tu control de lípidos y no
        sustituyen la valoración ni el tratamiento pautado por tu médico.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 36 },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginBottom: 6 },
  helperText: { fontSize: 13, lineHeight: 19, marginBottom: 14 },
  importRow: { flexDirection: 'row', gap: 10 },
  importBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  importBtnText: { fontSize: 14, fontWeight: '700' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  loadingText: { fontSize: 14, fontWeight: '600' },
  gridRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  gridItem: { flex: 1 },
  label: { fontSize: 12.5, fontWeight: '600', marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  primaryBtn: {
    marginTop: 6,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '700' },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  linkText: { fontSize: 13.5, fontWeight: '700' },
  targetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
    marginBottom: 12,
  },
  targetTile: {
    width: '48%',
    borderRadius: 12,
    padding: 12,
  },
  targetVal: { fontSize: 18, fontWeight: '800' },
  targetLbl: { fontSize: 12, marginTop: 2 },
  rationaleText: { fontSize: 12.5, lineHeight: 18, marginBottom: 4 },
  recalcBtn: { marginTop: 8 },
  historyItem: {
    borderTopWidth: 1,
    paddingTop: 12,
    marginTop: 12,
  },
  historyDate: { fontSize: 14, fontWeight: '700' },
  pillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  markerPill: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  markerLabel: { fontSize: 10.5, fontWeight: '700' },
  markerValue: { fontSize: 12.5, fontWeight: '800' },
  notesText: { fontSize: 12.5, marginTop: 6 },
  sexRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  sexBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  sexBtnText: { fontSize: 13.5, fontWeight: '700' },
  bmiStrip: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
  },
  bmiText: { fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  presetWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  presetChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  presetChipText: { fontSize: 11.5, fontWeight: '600' },
  extraStatusRow: { flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 6 },
  extraStatusBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: 'center',
  },
  extraStatusText: { fontSize: 12, fontWeight: '700' },
  addMarkerBtn: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addMarkerText: { fontSize: 12.5, fontWeight: '700' },
  disclaimer: { fontSize: 11.5, lineHeight: 17, textAlign: 'center', marginTop: 4 },
});
