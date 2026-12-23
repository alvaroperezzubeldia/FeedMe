import {
  EMPTY_NUTRITION,
  type AdvisorResponse,
  type AdvisorSuggestion,
  type CholesterolEffect,
  type ConfidenceLevel,
  type ExtraLabMarker,
  type FoodAnalysisItem,
  type FoodAnalysisResult,
  type FoodImageKind,
  type LabReportInput,
  type NutritionFacts,
  type TrafficLight,
} from '../../types/models';
import { normalizeReportDate, toDateKey } from '../../domain/dates';

/**
 * Extrae el primer objeto JSON válido de una respuesta de texto que pueda incluir
 * cercas ```json ... ``` o texto alrededor.
 */
export function extractJsonFromText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('La IA devolvió una respuesta vacía.');
  }

  // 1. Intento directo
  try {
    return JSON.parse(trimmed);
  } catch {
    // continúa
  }

  // 2. Bloque ```json ... ``` o ``` ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // continúa
    }
  }

  // 3. Primer '{' hasta último '}'
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate);
    } catch {
      // continúa
    }
  }

  throw new Error('No se pudo interpretar el JSON devuelto por la IA. Inténtalo de nuevo.');
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value * 10) / 10;
  }
  if (typeof value === 'string') {
    const parsed = Number(value.replace(',', '.').replace(/[^\d.-]/g, ''));
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed * 10) / 10;
    }
  }
  return fallback;
}

function parseStrictNonNegativeNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().replace(',', '.');
    if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function toNullableNumber(value: unknown): number | null {
  const parsed = parseStrictNonNegativeNumber(value);
  return parsed === null ? null : Math.round(parsed * 10) / 10;
}

function parseNutritionFacts(raw: unknown): NutritionFacts {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_NUTRITION };
  }
  const obj = raw as Record<string, unknown>;
  const hasAdded = obj.addedSugarG !== undefined && obj.addedSugarG !== null;
  const hasNatural = obj.naturalSugarG !== undefined && obj.naturalSugarG !== null;
  const rawSugar = toNumber(obj.sugarG);
  const addedSugarG = hasAdded ? toNumber(obj.addedSugarG) : 0;
  const naturalSugarG = hasNatural
    ? toNumber(obj.naturalSugarG)
    : Math.max(0, Math.round((rawSugar - addedSugarG) * 10) / 10);
  const sugarG =
    rawSugar > 0
      ? rawSugar
      : Math.round((addedSugarG + naturalSugarG) * 10) / 10;

  return {
    calories: Math.round(toNumber(obj.calories)),
    totalFatG: toNumber(obj.totalFatG),
    saturatedFatG: toNumber(obj.saturatedFatG),
    transFatG: toNumber(obj.transFatG),
    unsaturatedFatG: toNumber(obj.unsaturatedFatG),
    carbsG: toNumber(obj.carbsG),
    sugarG,
    addedSugarG,
    naturalSugarG,
    fiberG: toNumber(obj.fiberG),
    proteinG: toNumber(obj.proteinG),
    sodiumMg: Math.round(toNumber(obj.sodiumMg)),
    cholesterolMg: Math.round(toNumber(obj.cholesterolMg)),
    vitaminDMcg: toNumber(obj.vitaminDMcg),
  };
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
}

function parseFoodItems(value: unknown): FoodAnalysisItem[] {
  if (!Array.isArray(value)) return [];
  const result: FoodAnalysisItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) continue;
    const verdict: TrafficLight =
      item.verdict === 'red' || item.verdict === 'amber' ? item.verdict : 'green';
    result.push({
      name,
      servingDescription:
        typeof item.servingDescription === 'string' && item.servingDescription.trim()
          ? item.servingDescription.trim()
          : '1 ración',
      servingGrams: toNullableNumber(item.servingGrams),
      nutrients: parseNutritionFacts(item.nutrients),
      verdict,
      verdictReason:
        typeof item.verdictReason === 'string' && item.verdictReason.trim()
          ? item.verdictReason.trim()
          : 'Alimento desglosado.',
    });
  }
  return result;
}

export function parseFoodAnalysisResponse(rawText: string): FoodAnalysisResult {
  const parsed = extractJsonFromText(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('La respuesta de análisis de comida no tiene un formato válido.');
  }
  const obj = parsed as Record<string, unknown>;

  const kind: FoodImageKind =
    obj.kind === 'label' ? 'label' : obj.kind === 'text' ? 'text' : 'dish';
  const verdict: TrafficLight =
    obj.verdict === 'red' || obj.verdict === 'amber' ? obj.verdict : 'green';
  const confidence: ConfidenceLevel =
    obj.confidence === 'high' || obj.confidence === 'low' ? obj.confidence : 'medium';
  const cholesterolEffect: CholesterolEffect =
    obj.cholesterolEffect === 'helps_lower' || obj.cholesterolEffect === 'may_raise'
      ? obj.cholesterolEffect
      : 'neutral';

  const nutrientsPerServing = parseNutritionFacts(obj.nutrientsPerServing);
  const nutrientsPer100g =
    obj.nutrientsPer100g && typeof obj.nutrientsPer100g === 'object'
      ? parseNutritionFacts(obj.nutrientsPer100g)
      : null;

  return {
    kind,
    name:
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim()
        : kind === 'label'
        ? 'Producto envasado'
        : 'Plato analizado',
    brand: typeof obj.brand === 'string' && obj.brand.trim() ? obj.brand.trim() : null,
    servingDescription:
      typeof obj.servingDescription === 'string' && obj.servingDescription.trim()
        ? obj.servingDescription.trim()
        : '1 ración',
    servingGrams: toNullableNumber(obj.servingGrams),
    confidence,
    ingredients: parseStringArray(obj.ingredients),
    nutrientsPerServing,
    nutrientsPer100g,
    verdict,
    verdictReason:
      typeof obj.verdictReason === 'string' && obj.verdictReason.trim()
        ? obj.verdictReason.trim()
        : 'Análisis completado según tus objetivos diarios.',
    cholesterolEffect,
    cholesterolNote:
      typeof obj.cholesterolNote === 'string' && obj.cholesterolNote.trim()
        ? obj.cholesterolNote.trim()
        : cholesterolEffect === 'helps_lower'
        ? 'Aporta nutrientes favorables que ayudan a mejorar tu perfil de colesterol.'
        : cholesterolEffect === 'may_raise'
        ? 'Su contenido en grasas saturadas o trans puede elevar el colesterol LDL.'
        : 'No sube el colesterol directamente, pero tampoco aporta nutrientes clave para bajarlo.',
    recommendation:
      typeof obj.recommendation === 'string' && obj.recommendation.trim()
        ? obj.recommendation.trim()
        : 'Ajusta la ración según tu consumo del resto del día.',
    warnings: parseStringArray(obj.warnings),
    items: parseFoodItems(obj.items),
  };
}

function parseExtraMarkers(value: unknown): ExtraLabMarker[] {
  if (!Array.isArray(value)) return [];
  const list: ExtraLabMarker[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const m = raw as Record<string, unknown>;
    const name = typeof m.name === 'string' ? m.name.trim() : '';
    const numVal = parseStrictNonNegativeNumber(m.value);
    if (!name || numVal === null) continue;
    const status: ExtraLabMarker['status'] =
      m.status === 'high' || m.status === 'low' ? m.status : 'normal';
    list.push({
      name,
      value: numVal,
      unit: typeof m.unit === 'string' ? m.unit.trim() : '',
      status,
      dietaryNote: typeof m.dietaryNote === 'string' ? m.dietaryNote.trim() : '',
    });
  }
  return list;
}

export function parseBloodReportResponse(rawText: string): LabReportInput {
  const parsed = extractJsonFromText(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('La respuesta de la analítica no tiene un formato válido.');
  }
  const obj = parsed as Record<string, unknown>;
  const rawDate = typeof obj.reportDate === 'string' ? obj.reportDate.trim() : '';
  const validDate = normalizeReportDate(rawDate) ?? toDateKey();

  return {
    reportDate: validDate,
    totalCholesterol: toNullableNumber(obj.totalCholesterol),
    ldl: toNullableNumber(obj.ldl),
    hdl: toNullableNumber(obj.hdl),
    triglycerides: toNullableNumber(obj.triglycerides),
    glucose: toNullableNumber(obj.glucose),
    hba1c: toNullableNumber(obj.hba1c),
    vitaminD: toNullableNumber(obj.vitaminD),
    extraMarkers: parseExtraMarkers(obj.extraMarkers),
    notes: typeof obj.notes === 'string' ? obj.notes.trim() : '',
  };
}

export function parseAdvisorResponse(rawText: string): AdvisorResponse {
  const parsed = extractJsonFromText(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('La respuesta del asesor no tiene un formato válido.');
  }
  const obj = parsed as Record<string, unknown>;
  const verdict: TrafficLight =
    obj.verdict === 'red' || obj.verdict === 'amber' ? obj.verdict : 'green';

  let estimatedImpact: AdvisorResponse['estimatedImpact'] = null;
  if (obj.estimatedImpact && typeof obj.estimatedImpact === 'object') {
    const imp = obj.estimatedImpact as Record<string, unknown>;
    const name = typeof imp.name === 'string' ? imp.name.trim() : '';
    if (name) {
      estimatedImpact = {
        name,
        servingDescription:
          typeof imp.servingDescription === 'string' && imp.servingDescription.trim()
            ? imp.servingDescription.trim()
            : '1 ración',
        nutrients: parseNutritionFacts(imp.nutrients),
      };
    }
  }

  const suggestions: AdvisorSuggestion[] = [];
  if (Array.isArray(obj.suggestions)) {
    for (const raw of obj.suggestions) {
      if (!raw || typeof raw !== 'object') continue;
      const s = raw as Record<string, unknown>;
      const title = typeof s.title === 'string' ? s.title.trim() : '';
      if (!title) continue;
      const cholesterolEffect: CholesterolEffect =
        s.cholesterolEffect === 'helps_lower' || s.cholesterolEffect === 'may_raise'
          ? s.cholesterolEffect
          : 'neutral';
      suggestions.push({
        title,
        portion:
          typeof s.portion === 'string' && s.portion.trim() ? s.portion.trim() : '1 ración',
        why: typeof s.why === 'string' ? s.why.trim() : '',
        cholesterolEffect,
        nutrients: parseNutritionFacts(s.nutrients),
      });
    }
  }

  const offTopic = Boolean(obj.offTopic);
  if (offTopic) {
    return {
      answer:
        typeof obj.answer === 'string' && obj.answer.trim()
          ? obj.answer.trim()
          : 'Soy el asistente de nutrición de FeedMe y solo puedo ayudarte con tus comidas, tu colesterol, tu vitamina D y tus límites diarios.',
      verdict: 'green',
      cholesterolNote: '',
      estimatedImpact: null,
      suggestions: [],
      newPreferences: [],
      offTopic: true,
    };
  }

  return {
    answer:
      typeof obj.answer === 'string' && obj.answer.trim()
        ? obj.answer.trim()
        : 'Aquí tienes las opciones ajustadas a tu margen diario.',
    verdict,
    cholesterolNote:
      typeof obj.cholesterolNote === 'string' ? obj.cholesterolNote.trim() : '',
    estimatedImpact,
    suggestions,
    newPreferences: parseStringArray(obj.newPreferences),
    offTopic: false,
  };
}
