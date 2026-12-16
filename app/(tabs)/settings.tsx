import { Ionicons } from '@expo/vector-icons';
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
import { useFeedMe } from '@/src/context/FeedMeContext';
import { testAIConnection } from '@/src/services/ai/aiClient';
import { fetchOpenRouterFreeVisionModels } from '@/src/services/ai/openRouterProvider';
import {
  clearAllApiKeys,
  getGeminiApiKey,
  getOpenRouterApiKey,
  setGeminiApiKey,
  setOpenRouterApiKey,
} from '@/src/services/secureKeys';
import { useAppTheme } from '@/src/theme/colors';
import { AIProviderId, DEFAULT_AI_SETTINGS } from '@/src/types/models';

const DEFAULT_OPENROUTER_PRESETS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
];

const GEMINI_PRESETS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'];

export default function SettingsScreen() {
  const { palette } = useAppTheme();
  const { aiSettings, updateAISettings, resetAllData } = useFeedMe();

  const [provider, setProvider] = useState<AIProviderId>(aiSettings.provider);
  const [geminiModel, setGeminiModel] = useState(aiSettings.geminiModel);
  const [openRouterModel, setOpenRouterModel] = useState(aiSettings.openRouterModel);
  const [geminiKey, setGeminiKey] = useState('');
  const [openRouterKey, setOpenRouterKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loadingOrModels, setLoadingOrModels] = useState(false);
  const [openRouterPresets, setOpenRouterPresets] = useState<string[]>(DEFAULT_OPENROUTER_PRESETS);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const refreshOpenRouterModels = async (force = false) => {
    setLoadingOrModels(true);
    try {
      const live = await fetchOpenRouterFreeVisionModels(force);
      if (live.length > 0) {
        setOpenRouterPresets(live.slice(0, 8));
      }
    } finally {
      setLoadingOrModels(false);
    }
  };

  useEffect(() => {
    if (provider === 'openrouter') {
      refreshOpenRouterModels(false);
    }
  }, [provider]);

  useEffect(() => {
    setProvider(aiSettings.provider);
    setGeminiModel(aiSettings.geminiModel);
    setOpenRouterModel(aiSettings.openRouterModel);
  }, [aiSettings]);

  useEffect(() => {
    Promise.all([getGeminiApiKey(), getOpenRouterApiKey()]).then(([gKey, orKey]) => {
      setGeminiKey(gKey);
      setOpenRouterKey(orKey);
    });
  }, []);

  const handleSelectProvider = async (nextProvider: AIProviderId) => {
    setProvider(nextProvider);
    setTestResult(null);
    await updateAISettings({
      provider: nextProvider,
      geminiModel: geminiModel.trim() || DEFAULT_AI_SETTINGS.geminiModel,
      openRouterModel: openRouterModel.trim() || DEFAULT_AI_SETTINGS.openRouterModel,
    });
  };

  const handleSelectPreset = async (preset: string) => {
    setTestResult(null);
    if (provider === 'gemini') {
      setGeminiModel(preset);
      await updateAISettings({
        provider,
        geminiModel: preset,
        openRouterModel: openRouterModel.trim() || DEFAULT_AI_SETTINGS.openRouterModel,
      });
    } else {
      setOpenRouterModel(preset);
      await updateAISettings({
        provider,
        geminiModel: geminiModel.trim() || DEFAULT_AI_SETTINGS.geminiModel,
        openRouterModel: preset,
      });
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setTestResult(null);
    try {
      await Promise.all([
        updateAISettings({
          provider,
          geminiModel: geminiModel.trim() || DEFAULT_AI_SETTINGS.geminiModel,
          openRouterModel: openRouterModel.trim() || DEFAULT_AI_SETTINGS.openRouterModel,
        }),
        setGeminiApiKey(geminiKey),
        setOpenRouterApiKey(openRouterKey),
      ]);
      Alert.alert('Guardado', 'Configuración de IA guardada de forma segura en tu dispositivo.');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const activeKey = provider === 'gemini' ? geminiKey : openRouterKey;
      const reply = await testAIConnection({
        settings: {
          provider,
          geminiModel: geminiModel.trim() || DEFAULT_AI_SETTINGS.geminiModel,
          openRouterModel: openRouterModel.trim() || DEFAULT_AI_SETTINGS.openRouterModel,
        },
        apiKey: activeKey,
      });
      setTestResult({
        ok: true,
        message: `Conexión correcta con ${provider === 'gemini' ? 'Gemini API' : 'OpenRouter'}: "${reply}"`,
      });
    } catch (e) {
      setTestResult({
        ok: false,
        message: e instanceof Error ? e.message : 'Error al probar la conexión.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleResetData = () => {
    Alert.alert(
      'Borrar datos locales',
      'Se eliminarán tus comidas registradas, analíticas y objetivos. Las API keys se mantendrán salvo que las borres aparte.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar todo',
          style: 'destructive',
          onPress: async () => {
            await resetAllData();
            Alert.alert('Hecho', 'Se han borrado todos los registros locales.');
          },
        },
      ]
    );
  };

  const handleClearKeys = () => {
    Alert.alert('Eliminar API Keys', '¿Quieres borrar las claves guardadas de este móvil?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await clearAllApiKeys();
          setGeminiKey('');
          setOpenRouterKey('');
          setTestResult(null);
        },
      },
    ]);
  };

  const activeKeyValue = provider === 'gemini' ? geminiKey : openRouterKey;

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}>
      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Proveedor de IA</Text>
        <Text style={[styles.helperText, { color: palette.textSecondary }]}>
          Elige qué API usar para analizar tus fotos de platos, etiquetas e informes. Tus claves se
          guardan cifradas solo en este dispositivo.
        </Text>

        <View style={styles.segmentRow}>
          <Pressable
            onPress={() => handleSelectProvider('gemini')}
            style={[
              styles.segmentBtn,
              {
                borderColor: provider === 'gemini' ? palette.primary : palette.border,
                backgroundColor:
                  provider === 'gemini' ? palette.primarySoft : palette.surfaceElevated,
              },
            ]}>
            <Text
              style={[
                styles.segmentText,
                { color: provider === 'gemini' ? palette.primary : palette.textSecondary },
              ]}>
              Gemini API (Free Tier)
            </Text>
          </Pressable>

          <Pressable
            onPress={() => handleSelectProvider('openrouter')}
            style={[
              styles.segmentBtn,
              {
                borderColor: provider === 'openrouter' ? palette.primary : palette.border,
                backgroundColor:
                  provider === 'openrouter' ? palette.primarySoft : palette.surfaceElevated,
              },
            ]}>
            <Text
              style={[
                styles.segmentText,
                { color: provider === 'openrouter' ? palette.primary : palette.textSecondary },
              ]}>
              OpenRouter
            </Text>
          </Pressable>
        </View>

        {provider === 'gemini' ? (
          <View style={[styles.infoBox, { backgroundColor: palette.blueSoft }]}>
            <Ionicons name="information-circle-outline" size={18} color={palette.blue} />
            <Text style={[styles.infoText, { color: palette.blue }]}>
              Consigue una API Key gratuita (sin tarjeta ni cargos extra) en Google AI Studio
              (aistudio.google.com/apikey).
            </Text>
          </View>
        ) : (
          <View style={[styles.infoBox, { backgroundColor: palette.blueSoft }]}>
            <Ionicons name="information-circle-outline" size={18} color={palette.blue} />
            <Text style={[styles.infoText, { color: palette.blue }]}>
              En OpenRouter (openrouter.ai/keys) puedes usar modelos con sufijo :free sin coste o
              establecer un límite máximo prepago.
            </Text>
          </View>
        )}
      </Card>

      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>
          Credenciales y modelo ({provider === 'gemini' ? 'Gemini' : 'OpenRouter'})
        </Text>

        <Text style={[styles.label, { color: palette.textSecondary }]}>API Key</Text>
        <View style={styles.inputRow}>
          <TextInput
            value={activeKeyValue}
            onChangeText={provider === 'gemini' ? setGeminiKey : setOpenRouterKey}
            placeholder={provider === 'gemini' ? 'AIzaSy... o AQ....' : 'sk-or-v1-...'}
            placeholderTextColor={palette.textMuted}
            secureTextEntry={!showKey}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              styles.flexInput,
              {
                color: palette.text,
                borderColor: palette.border,
                backgroundColor: palette.surfaceElevated,
              },
            ]}
          />
          <Pressable
            onPress={() => setShowKey((prev) => !prev)}
            style={[styles.iconBtn, { borderColor: palette.border }]}>
            <Ionicons
              name={showKey ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={palette.textSecondary}
            />
          </Pressable>
        </View>

        <View style={styles.modelLabelRow}>
          <Text style={[styles.label, { color: palette.textSecondary, marginBottom: 0 }]}>
            Modelo con visión
          </Text>
          {provider === 'openrouter' && (
            <Pressable
              onPress={() => refreshOpenRouterModels(true)}
              disabled={loadingOrModels}
              style={styles.refreshBtn}>
              {loadingOrModels ? (
                <ActivityIndicator size="small" color={palette.primary} />
              ) : (
                <>
                  <Ionicons name="refresh-outline" size={14} color={palette.primary} />
                  <Text style={[styles.refreshText, { color: palette.primary }]}>
                    Actualizar gratis
                  </Text>
                </>
              )}
            </Pressable>
          )}
        </View>
        <TextInput
          value={provider === 'gemini' ? geminiModel : openRouterModel}
          onChangeText={provider === 'gemini' ? setGeminiModel : setOpenRouterModel}
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            {
              color: palette.text,
              borderColor: palette.border,
              backgroundColor: palette.surfaceElevated,
            },
          ]}
        />

        <View style={styles.presetRow}>
          {(provider === 'gemini' ? GEMINI_PRESETS : openRouterPresets).map((preset) => {
            const isSelected =
              (provider === 'gemini' ? geminiModel : openRouterModel) === preset;
            return (
              <Pressable
                key={preset}
                onPress={() => handleSelectPreset(preset)}
                style={[
                  styles.presetChip,
                  {
                    borderColor: isSelected ? palette.primary : palette.border,
                    backgroundColor: isSelected ? palette.primarySoft : palette.surfaceElevated,
                  },
                ]}>
                <Text
                  style={[
                    styles.presetText,
                    { color: isSelected ? palette.primary : palette.textSecondary },
                  ]}
                  numberOfLines={1}>
                  {preset}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {testResult && (
          <View
            style={[
              styles.infoBox,
              {
                backgroundColor: testResult.ok ? palette.greenSoft : palette.redSoft,
                marginTop: 12,
              },
            ]}>
            <Ionicons
              name={testResult.ok ? 'checkmark-circle' : 'warning'}
              size={18}
              color={testResult.ok ? palette.green : palette.red}
            />
            <Text
              style={[
                styles.infoText,
                { color: testResult.ok ? palette.green : palette.red },
              ]}>
              {testResult.message}
            </Text>
          </View>
        )}

        <View style={styles.actionRow}>
          <Pressable
            onPress={handleTest}
            disabled={testing}
            style={[
              styles.secondaryBtn,
              { borderColor: palette.primary, backgroundColor: palette.surface },
            ]}>
            {testing ? (
              <ActivityIndicator size="small" color={palette.primary} />
            ) : (
              <Text style={[styles.secondaryBtnText, { color: palette.primary }]}>
                Probar conexión
              </Text>
            )}
          </Pressable>

          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={[styles.primaryBtn, { backgroundColor: palette.primary }]}>
            {saving ? (
              <ActivityIndicator size="small" color={palette.primaryText} />
            ) : (
              <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>Guardar</Text>
            )}
          </Pressable>
        </View>
      </Card>

      <Card>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Privacidad y datos</Text>
        <Text style={[styles.helperText, { color: palette.textSecondary }]}>
          Toda tu información (comidas, fotos, perfil y analíticas) se almacena en SQLite local en
          tu teléfono. Al analizar un plato o consultar al Asesor, se envían al proveedor de IA que
          hayas elegido la imagen/consulta junto con tus objetivos, parámetros de analítica y (si lo
          activas en Analítica) tu perfil físico.
        </Text>

        <View style={styles.dangerActions}>
          <Pressable
            onPress={handleClearKeys}
            style={[styles.dangerBtn, { borderColor: palette.border }]}>
            <Text style={[styles.dangerBtnText, { color: palette.text }]}>Eliminar API Keys</Text>
          </Pressable>
          <Pressable
            onPress={handleResetData}
            style={[styles.dangerBtn, { borderColor: palette.red }]}>
            <Text style={[styles.dangerBtnText, { color: palette.red }]}>
              Borrar diario y analíticas
            </Text>
          </Pressable>
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
  },
  helperText: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  segmentBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '500',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  modelLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 6,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  refreshText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  flexInput: {
    flex: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  iconBtn: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  presetChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  presetText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  dangerActions: {
    gap: 10,
  },
  dangerBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
