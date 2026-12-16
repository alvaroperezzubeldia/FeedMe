import {
  AISettings,
  AdvisorResponse,
  DailyTargets,
  FoodAnalysisResult,
  FoodScanMode,
  LabReport,
  LabReportInput,
  NutritionFacts,
  SavedFood,
  UserProfile,
} from '@/src/types/models';
import { getGeminiApiKey, getOpenRouterApiKey } from '@/src/services/secureKeys';
import { AIProviderError, callGeminiMultimodal } from './geminiProvider';
import {
  callOpenRouterMultimodal,
  fetchOpenRouterFreeVisionModels,
} from './openRouterProvider';
import {
  parseAdvisorResponse,
  parseBloodReportResponse,
  parseFoodAnalysisResponse,
} from './parsers';
import {
  buildAdvisorPrompt,
  buildBloodReportPrompt,
  buildFoodAnalysisPrompt,
  buildFoodTextPrompt,
  buildRefineFoodPrompt,
} from './prompts';
import { updateAIHealth } from './providerHealth';

const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];

function buildGeminiCandidateList(primaryModel: string): string[] {
  const trimmed = primaryModel.trim();
  const list = [trimmed, ...GEMINI_FALLBACK_MODELS].filter(Boolean);
  return list.filter((m, idx) => list.indexOf(m) === idx);
}

async function invokeActiveProvider(params: {
  settings: AISettings;
  prompt: string;
  media?: { base64: string; mimeType: string };
  expectJson?: boolean;
  overrideApiKey?: string;
  allowFallback?: boolean;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
}): Promise<string> {
  const {
    settings,
    prompt,
    media,
    expectJson = true,
    overrideApiKey,
    allowFallback = true,
    signal,
    onStatus,
  } = params;

  if (settings.provider === 'openrouter') {
    const apiKey = overrideApiKey ?? (await getOpenRouterApiKey());
    const primary = settings.openRouterModel.trim() || 'openrouter/free';
    const candidates: string[] = [primary];

    if (allowFallback) {
      const liveModels = await fetchOpenRouterFreeVisionModels();
      for (const m of liveModels) {
        if (!candidates.includes(m) && candidates.length < 4) {
          candidates.push(m);
        }
      }
    }

    let lastError: unknown = null;
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      onStatus?.(
        i === 0
          ? `Analizando con ${candidate}...`
          : `${candidates[i - 1]} no disponible · Probando ${candidate}...`
      );
      try {
        const text = await callOpenRouterMultimodal({
          apiKey,
          model: candidate,
          prompt,
          media,
          signal,
        });
        if (i === 0) {
          updateAIHealth({
            state: 'ok',
            model: candidate,
            message: `${candidate} · Disponible`,
          });
        } else {
          updateAIHealth({
            state: 'fallback',
            model: candidate,
            message: `${primary} no disponible · Usado ${candidate}`,
          });
        }
        return text;
      } catch (e) {
        lastError = e;
        if (e instanceof AIProviderError && e.isAuthError) {
          updateAIHealth({
            state: 'error',
            model: candidate,
            message: 'Revisa tu API Key de OpenRouter en Ajustes',
          });
          throw e;
        }
        const canTryNext =
          i < candidates.length - 1 &&
          e instanceof AIProviderError &&
          (e.isRetryable || e.isRateLimit || e.status === 404 || e.status === 400);
        if (!canTryNext) {
          break;
        }
      }
    }

    const isSat =
      lastError instanceof AIProviderError && (lastError.isRateLimit || lastError.isRetryable);
    updateAIHealth({
      state: isSat ? 'saturated' : 'error',
      model: primary,
      message: isSat
        ? 'Modelos gratis de OpenRouter saturados · Reintenta en unos segundos'
        : 'Error en OpenRouter',
    });
    throw lastError;
  }

  const apiKey = overrideApiKey ?? (await getGeminiApiKey());
  const candidates = allowFallback
    ? buildGeminiCandidateList(settings.geminiModel)
    : [settings.geminiModel.trim()];

  let lastError: unknown = null;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    onStatus?.(
      i === 0
        ? `Analizando con ${candidate}...`
        : `${candidates[i - 1]} ocupado · Probando ${candidate}...`
    );
    try {
      const text = await callGeminiMultimodal({
        apiKey,
        model: candidate,
        prompt,
        media,
        expectJson,
        signal,
      });
      if (i === 0) {
        updateAIHealth({
          state: 'ok',
          model: candidate,
          message: `${candidate} · Disponible`,
        });
      } else {
        updateAIHealth({
          state: 'fallback',
          model: candidate,
          message: `${candidates[0]} saturado · Usado ${candidate}`,
        });
      }
      return text;
    } catch (e) {
      lastError = e;
      if (e instanceof AIProviderError && e.isAuthError) {
        updateAIHealth({
          state: 'error',
          model: candidate,
          message: 'Revisa tu API Key en Ajustes',
        });
        throw e;
      }
      const canTryNext =
        i < candidates.length - 1 &&
        e instanceof AIProviderError &&
        (e.isRetryable || e.isRateLimit || e.status === 404);
      if (!canTryNext) {
        break;
      }
    }
  }

  const isSat =
    lastError instanceof AIProviderError && (lastError.isRateLimit || lastError.isRetryable);
  updateAIHealth({
    state: isSat ? 'saturated' : 'error',
    model: settings.geminiModel,
    message: isSat
      ? 'Modelos Gemini saturados · Reintenta en unos segundos'
      : 'No se pudo conectar con Gemini',
  });
  throw lastError;
}

export async function analyzeFoodImage(params: {
  settings: AISettings;
  base64: string;
  mimeType: string;
  mode: FoodScanMode;
  labReport: LabReport | null;
  targets: DailyTargets;
  consumedToday: NutritionFacts;
  userProfile?: UserProfile | null;
  userNote?: string;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
}): Promise<FoodAnalysisResult> {
  const prompt = buildFoodAnalysisPrompt({
    mode: params.mode,
    labReport: params.labReport,
    targets: params.targets,
    consumedToday: params.consumedToday,
    userProfile: params.userProfile,
    userNote: params.userNote,
  });

  const rawText = await invokeActiveProvider({
    settings: params.settings,
    prompt,
    media: { base64: params.base64, mimeType: params.mimeType },
    expectJson: true,
    allowFallback: true,
    signal: params.signal,
    onStatus: params.onStatus,
  });

  return parseFoodAnalysisResponse(rawText);
}

export async function analyzeFoodText(params: {
  settings: AISettings;
  description: string;
  labReport: LabReport | null;
  targets: DailyTargets;
  consumedToday: NutritionFacts;
  userProfile?: UserProfile | null;
  savedFoods?: SavedFood[];
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
}): Promise<FoodAnalysisResult> {
  const prompt = buildFoodTextPrompt({
    description: params.description,
    labReport: params.labReport,
    targets: params.targets,
    consumedToday: params.consumedToday,
    userProfile: params.userProfile,
    savedFoods: params.savedFoods,
  });

  const rawText = await invokeActiveProvider({
    settings: params.settings,
    prompt,
    expectJson: true,
    allowFallback: true,
    signal: params.signal,
    onStatus: params.onStatus,
  });

  const parsed = parseFoodAnalysisResponse(rawText);
  return { ...parsed, kind: 'text' };
}

export async function refineFoodAnalysis(params: {
  settings: AISettings;
  baseName: string;
  baseServing: string;
  baseNutrients: NutritionFacts;
  additionNote: string;
  labReport: LabReport | null;
  targets: DailyTargets;
  consumedToday: NutritionFacts;
  userProfile?: UserProfile | null;
  savedFoods?: SavedFood[];
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
}): Promise<FoodAnalysisResult> {
  const prompt = buildRefineFoodPrompt({
    baseName: params.baseName,
    baseServing: params.baseServing,
    baseNutrients: params.baseNutrients,
    additionNote: params.additionNote,
    labReport: params.labReport,
    targets: params.targets,
    consumedToday: params.consumedToday,
    userProfile: params.userProfile,
    savedFoods: params.savedFoods,
  });

  const rawText = await invokeActiveProvider({
    settings: params.settings,
    prompt,
    expectJson: true,
    allowFallback: true,
    signal: params.signal,
    onStatus: params.onStatus,
  });

  return parseFoodAnalysisResponse(rawText);
}

export async function askNutritionAdvisor(params: {
  settings: AISettings;
  question: string;
  labReport: LabReport | null;
  targets: DailyTargets;
  consumedToday: NutritionFacts;
  userProfile?: UserProfile | null;
  preferences?: string[];
  history?: Array<{ question: string; answer: string }>;
  media?: { base64: string; mimeType: string };
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
}): Promise<AdvisorResponse> {
  const prompt = buildAdvisorPrompt({
    question: params.question,
    labReport: params.labReport,
    targets: params.targets,
    consumedToday: params.consumedToday,
    userProfile: params.userProfile,
    preferences: params.preferences,
    history: params.history,
    hasImage: Boolean(params.media),
  });

  const rawText = await invokeActiveProvider({
    settings: params.settings,
    prompt,
    media: params.media,
    expectJson: true,
    allowFallback: true,
    signal: params.signal,
    onStatus: params.onStatus,
  });

  return parseAdvisorResponse(rawText);
}

export async function extractBloodReportFromFile(params: {
  settings: AISettings;
  base64: string;
  mimeType: string;
}): Promise<LabReportInput> {
  const prompt = buildBloodReportPrompt();
  const rawText = await invokeActiveProvider({
    settings: params.settings,
    prompt,
    media: { base64: params.base64, mimeType: params.mimeType },
    expectJson: true,
    allowFallback: true,
  });

  return parseBloodReportResponse(rawText);
}

export async function testAIConnection(params: {
  settings: AISettings;
  apiKey: string;
}): Promise<string> {
  const text = await invokeActiveProvider({
    settings: params.settings,
    prompt: 'Responde únicamente con la palabra OK.',
    expectJson: false,
    overrideApiKey: params.apiKey,
    allowFallback: false,
  });
  return text.slice(0, 60);
}
