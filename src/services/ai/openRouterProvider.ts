import { AIProviderError } from './geminiProvider';

interface OpenRouterModelEntry {
  id?: string;
  pricing?: {
    prompt?: string;
    completion?: string;
  };
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
  };
}

interface OpenRouterModelsResponse {
  data?: OpenRouterModelEntry[];
}

const FALLBACK_OPENROUTER_VISION_MODELS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
];

let cachedFreeModels: { models: string[]; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 30 * 60 * 1000;

/**
 * Consulta en tiempo real los modelos gratuitos con visión (imagen + texto -> texto)
 * disponibles actualmente en OpenRouter (sin coste ni API key requerida).
 */
export async function fetchOpenRouterFreeVisionModels(forceRefresh = false): Promise<string[]> {
  if (
    !forceRefresh &&
    cachedFreeModels &&
    Date.now() - cachedFreeModels.fetchedAt < CACHE_TTL_MS &&
    cachedFreeModels.models.length > 0
  ) {
    return cachedFreeModels.models;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      signal: controller.signal,
    });
    if (!res.ok) {
      return cachedFreeModels?.models ?? FALLBACK_OPENROUTER_VISION_MODELS;
    }
    const json = (await res.json()) as OpenRouterModelsResponse;
    const rawList = Array.isArray(json.data) ? json.data : [];

    const filtered = rawList
      .filter((m) => {
        const id = m.id ?? '';
        if (!id) return false;
        const isFree =
          id === 'openrouter/free' ||
          id.endsWith(':free') ||
          (m.pricing?.prompt === '0' && m.pricing?.completion === '0');
        if (!isFree) return false;
        const inputs = m.architecture?.input_modalities ?? [];
        const outputs = m.architecture?.output_modalities ?? [];
        return inputs.includes('image') && inputs.includes('text') && outputs.includes('text');
      })
      .map((m) => m.id as string);

    // Priorizar openrouter/free y modelos Gemma/VL al principio
    filtered.sort((a, b) => {
      const score = (id: string) => {
        if (id === 'openrouter/free') return 0;
        if (id.includes('gemma')) return 1;
        if (id.includes('gemini')) return 2;
        if (id.includes('qwen') || id.includes('llama') || id.includes('nemotron')) return 3;
        return 4;
      };
      return score(a) - score(b);
    });

    const result = filtered.length > 0 ? filtered : FALLBACK_OPENROUTER_VISION_MODELS;
    cachedFreeModels = { models: result, fetchedAt: Date.now() };
    return result;
  } catch {
    return cachedFreeModels?.models ?? FALLBACK_OPENROUTER_VISION_MODELS;
  } finally {
    clearTimeout(timer);
  }
}

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    code?: number | string;
    message?: string;
  };
}

export async function callOpenRouterMultimodal(params: {
  apiKey: string;
  model: string;
  prompt: string;
  media?: { base64: string; mimeType: string };
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { apiKey, model, prompt, media, timeoutMs = 40000, signal } = params;

  if (!apiKey.trim()) {
    throw new AIProviderError(
      'Falta la API Key de OpenRouter. Ve a Ajustes para añadir tu clave.',
      { isAuthError: true }
    );
  }

  const content: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }];
  if (media) {
    if (media.mimeType === 'application/pdf') {
      content.push({
        type: 'file',
        file: {
          filename: 'analitica.pdf',
          file_data: `data:application/pdf;base64,${media.base64}`,
        },
      });
    } else {
      content.push({
        type: 'image_url',
        image_url: {
          url: `data:${media.mimeType};base64,${media.base64}`,
        },
      });
    }
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort);

  let response: Response;
  try {
    response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
        'HTTP-Referer': 'https://feedme.local',
        'X-Title': 'FeedMe Cholesterol Tracker',
      },
      body: JSON.stringify({
        model: model.trim(),
        temperature: 0.2,
        messages: [
          {
            role: 'user',
            content: media ? content : prompt,
          },
        ],
      }),
      signal: controller.signal,
    });
  } catch {
    if (signal?.aborted) {
      throw new AIProviderError('Análisis cancelado por el usuario.', { isRetryable: false });
    }
    if (timedOut) {
      throw new AIProviderError(
        `OpenRouter tardó demasiado en responder (timeout ${Math.round(timeoutMs / 1000)}s).`,
        { isRetryable: true, isRateLimit: true }
      );
    }
    throw new AIProviderError(
      'Sin conexión con OpenRouter. Comprueba tu acceso a internet y pulsa Reintentar.',
      { isRetryable: true }
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }

  let data: OpenRouterResponse | null = null;
  try {
    data = (await response.json()) as OpenRouterResponse;
  } catch {
    // ignore
  }

  if (!response.ok) {
    const apiMsg = data?.error?.message || `HTTP ${response.status}`;
    if (response.status === 401 || response.status === 403) {
      throw new AIProviderError(
        `API Key de OpenRouter inválida o sin créditos (${apiMsg}). Revisa Ajustes.`,
        { status: response.status, isAuthError: true }
      );
    }
    if (response.status === 429) {
      throw new AIProviderError(
        'Límite de peticiones alcanzado en OpenRouter (429). Espera unos segundos o cambia de modelo/proveedor en Ajustes.',
        { status: response.status, isRateLimit: true, isRetryable: true }
      );
    }
    if (response.status === 503 || response.status === 500 || response.status === 502 || response.status === 504) {
      throw new AIProviderError(
        `El modelo "${model}" en OpenRouter está temporalmente saturado (${response.status}).`,
        { status: response.status, isRateLimit: true, isRetryable: true }
      );
    }
    if (response.status === 404 || response.status === 400) {
      throw new AIProviderError(
        `El modelo "${model}" en OpenRouter no está disponible o no admite este formato (${apiMsg}).`,
        { status: response.status, isRetryable: response.status === 404 }
      );
    }
    throw new AIProviderError(`Error de OpenRouter (${response.status}): ${apiMsg}`, {
      status: response.status,
      isRetryable: response.status >= 500,
    });
  }

  const rawContent = data?.choices?.[0]?.message?.content;
  const text =
    typeof rawContent === 'string'
      ? rawContent.trim()
      : Array.isArray(rawContent)
      ? rawContent
          .map((part) => part.text ?? '')
          .join('')
          .trim()
      : '';

  if (!text) {
    throw new AIProviderError('OpenRouter no devolvió contenido en la respuesta.', {
      isRetryable: true,
    });
  }
  return text;
}
