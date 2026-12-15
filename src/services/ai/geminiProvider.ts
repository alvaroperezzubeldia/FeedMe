export class AIProviderError extends Error {
  status?: number;
  isRateLimit: boolean;
  isAuthError: boolean;
  isRetryable: boolean;

  constructor(
    message: string,
    options?: {
      status?: number;
      isRateLimit?: boolean;
      isAuthError?: boolean;
      isRetryable?: boolean;
    }
  ) {
    super(message);
    this.name = 'AIProviderError';
    this.status = options?.status;
    this.isRateLimit = Boolean(options?.isRateLimit);
    this.isAuthError = Boolean(options?.isAuthError);
    this.isRetryable = Boolean(options?.isRetryable);
  }
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export async function callGeminiMultimodal(params: {
  apiKey: string;
  model: string;
  prompt: string;
  media?: { base64: string; mimeType: string };
  expectJson?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const {
    apiKey,
    model,
    prompt,
    media,
    expectJson = true,
    timeoutMs = 40000,
    signal,
  } = params;

  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new AIProviderError(
      'Falta la API Key de Gemini. Ve a Ajustes y pega tu clave gratuita de Google AI Studio.',
      { isAuthError: true }
    );
  }

  const encodedModel = encodeURIComponent(model.trim());
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`;

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (media) {
    parts.push({
      inline_data: {
        mime_type: media.mimeType,
        data: media.base64,
      },
    });
  }

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      ...(expectJson ? { responseMimeType: 'application/json' } : {}),
    },
  };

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
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    if (signal?.aborted) {
      throw new AIProviderError('Análisis cancelado por el usuario.', { isRetryable: false });
    }
    if (timedOut) {
      throw new AIProviderError(
        `El modelo ${model} tardó demasiado en responder (timeout ${Math.round(timeoutMs / 1000)}s).`,
        { isRetryable: true, isRateLimit: true }
      );
    }
    throw new AIProviderError(
      'Sin conexión con Google Gemini. Comprueba tu acceso a internet y pulsa Reintentar.',
      { isRetryable: true }
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }

  let data: GeminiGenerateContentResponse | null = null;
  try {
    data = (await response.json()) as GeminiGenerateContentResponse;
  } catch {
    // ignore JSON parse failure on non-JSON error
  }

  if (!response.ok) {
    const apiMsg = data?.error?.message || `HTTP ${response.status}`;
    if (response.status === 401 || response.status === 403) {
      throw new AIProviderError(
        `API Key de Gemini inválida o sin permisos (${apiMsg}). Revisa tu clave en Ajustes.`,
        { status: response.status, isAuthError: true }
      );
    }
    if (response.status === 429) {
      throw new AIProviderError(
        'Has alcanzado el límite temporal del Free Tier de Gemini (429). Espera unos segundos y pulsa Reintentar, o cambia de modelo/proveedor en Ajustes.',
        { status: response.status, isRateLimit: true, isRetryable: true }
      );
    }
    if (response.status === 503 || response.status === 500 || response.status === 502 || response.status === 504) {
      throw new AIProviderError(
        `El modelo de Gemini está temporalmente saturado (${response.status}). Espera unos segundos y pulsa Reintentar, o prueba otro modelo en Ajustes.`,
        { status: response.status, isRateLimit: true, isRetryable: true }
      );
    }
    if (response.status === 404) {
      throw new AIProviderError(
        `Modelo "${model}" no disponible en Gemini (${apiMsg}). Prueba con "gemini-3.5-flash-lite" o "gemini-3.5-flash" en Ajustes.`,
        { status: response.status }
      );
    }
    throw new AIProviderError(`Error de Gemini (${response.status}): ${apiMsg}`, {
      status: response.status,
      isRetryable: response.status >= 500,
    });
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new AIProviderError('Gemini no devolvió texto en la respuesta. Intenta con otra foto.');
  }
  return text;
}
