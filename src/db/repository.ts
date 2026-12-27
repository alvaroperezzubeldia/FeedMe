import {
  AISettings,
  AdvisorChatEntry,
  AdvisorResponse,
  CholesterolEffect,
  DEFAULT_AI_SETTINGS,
  DailySummary,
  DailyTargets,
  EMPTY_NUTRITION,
  EMPTY_USER_PROFILE,
  ExtraLabMarker,
  FoodImageKind,
  LabReport,
  LabReportInput,
  MealLog,
  MealLogInput,
  NutritionFacts,
  SavedFood,
  SavedFoodInput,
  TrafficLight,
  UserProfile,
} from '@/src/types/models';
import { mergeLatestLabReports } from '@/src/domain/targetsEngine';
import { getDatabase } from './database';

// ---- Settings ----

export async function getAISettings(): Promise<AISettings> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    `SELECT key, value FROM app_settings WHERE key IN ('ai_provider', 'gemini_model', 'openrouter_model')`
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const provider = map.get('ai_provider') === 'openrouter' ? 'openrouter' : 'gemini';
  const savedGeminiModel = map.get('gemini_model');
  const geminiModel =
    !savedGeminiModel || savedGeminiModel === 'gemini-2.5-flash'
      ? DEFAULT_AI_SETTINGS.geminiModel
      : savedGeminiModel;
  const savedOrModel = map.get('openrouter_model');
  const openRouterModel =
    !savedOrModel || savedOrModel === 'google/gemini-2.0-flash-exp:free'
      ? DEFAULT_AI_SETTINGS.openRouterModel
      : savedOrModel;
  return {
    provider,
    geminiModel,
    openRouterModel,
  };
}

export async function saveAISettings(settings: AISettings): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT OR REPLACE INTO app_settings (key, value) VALUES ('ai_provider', ?)`,
      settings.provider
    );
    await db.runAsync(
      `INSERT OR REPLACE INTO app_settings (key, value) VALUES ('gemini_model', ?)`,
      settings.geminiModel.trim() || DEFAULT_AI_SETTINGS.geminiModel
    );
    await db.runAsync(
      `INSERT OR REPLACE INTO app_settings (key, value) VALUES ('openrouter_model', ?)`,
      settings.openRouterModel.trim() || DEFAULT_AI_SETTINGS.openRouterModel
    );
  });
}

// ---- Lab Reports ----

interface LabReportRow {
  id: number;
  report_date: string;
  total_cholesterol: number | null;
  ldl: number | null;
  hdl: number | null;
  triglycerides: number | null;
  glucose: number | null;
  hba1c: number | null;
  vitamin_d: number | null;
  extra_markers_json: string | null;
  notes: string;
  created_at: string;
}

function mapLabRow(row: LabReportRow): LabReport {
  const extraMarkers = row.extra_markers_json
    ? safeParseJson<ExtraLabMarker[]>(row.extra_markers_json, [])
    : [];
  return {
    id: row.id,
    reportDate: row.report_date,
    totalCholesterol: row.total_cholesterol,
    ldl: row.ldl,
    hdl: row.hdl,
    triglycerides: row.triglycerides,
    glucose: row.glucose,
    hba1c: row.hba1c,
    vitaminD: row.vitamin_d ?? null,
    extraMarkers: Array.isArray(extraMarkers) ? extraMarkers : [],
    notes: row.notes,
    createdAt: row.created_at,
  };
}

export async function listLabReports(): Promise<LabReport[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<LabReportRow>(
    `SELECT * FROM lab_reports ORDER BY report_date DESC, id DESC`
  );
  return rows.map(mapLabRow);
}

export async function getLatestLabReport(): Promise<LabReport | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<LabReportRow>(
    `SELECT * FROM lab_reports ORDER BY report_date DESC, id DESC LIMIT 1`
  );
  return row ? mapLabRow(row) : null;
}

export async function insertLabReport(input: LabReportInput): Promise<LabReport> {
  const db = await getDatabase();
  const createdAt = new Date().toISOString();
  const result = await db.runAsync(
    `INSERT INTO lab_reports (
      report_date, total_cholesterol, ldl, hdl, triglycerides, glucose, hba1c, vitamin_d, extra_markers_json, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.reportDate,
    input.totalCholesterol,
    input.ldl,
    input.hdl,
    input.triglycerides,
    input.glucose,
    input.hba1c,
    input.vitaminD,
    JSON.stringify(input.extraMarkers ?? []),
    input.notes,
    createdAt
  );
  return {
    ...input,
    id: result.lastInsertRowId,
    createdAt,
  };
}

export async function deleteLabReport(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM lab_reports WHERE id = ?`, id);
}

// ---- Daily Targets ----

interface DailyTargetsRow {
  max_saturated_fat_g: number;
  max_trans_fat_g: number;
  max_sugar_g: number;
  max_cholesterol_mg: number;
  min_fiber_g: number;
  min_vitamin_d_mcg: number | null;
  max_sodium_mg: number;
  min_protein_g: number | null;
  target_calories: number;
  source: string;
  rationale_json: string;
  updated_at: string;
}

export async function getDailyTargets(): Promise<DailyTargets | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<DailyTargetsRow>(
    `SELECT * FROM daily_targets WHERE id = 1`
  );
  if (!row) return null;
  let rationale: string[] = [];
  try {
    rationale = JSON.parse(row.rationale_json);
  } catch {
    rationale = [];
  }
  return {
    maxSaturatedFatG: row.max_saturated_fat_g,
    maxTransFatG: row.max_trans_fat_g,
    maxSugarG: row.max_sugar_g,
    maxCholesterolMg: row.max_cholesterol_mg,
    minFiberG: row.min_fiber_g,
    minVitaminDMcg: row.min_vitamin_d_mcg ?? 15,
    maxSodiumMg: row.max_sodium_mg,
    minProteinG: row.min_protein_g ?? 50,
    targetCalories: row.target_calories,
    source: row.source === 'manual' ? 'manual' : 'auto',
    rationale,
    updatedAt: row.updated_at,
  };
}

export async function saveDailyTargets(targets: DailyTargets): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO daily_targets (
      id, max_saturated_fat_g, max_trans_fat_g, max_sugar_g,
      max_cholesterol_mg, min_fiber_g, min_vitamin_d_mcg, max_sodium_mg, min_protein_g, target_calories,
      source, rationale_json, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    targets.maxSaturatedFatG,
    targets.maxTransFatG,
    targets.maxSugarG,
    targets.maxCholesterolMg,
    targets.minFiberG,
    targets.minVitaminDMcg,
    targets.maxSodiumMg,
    targets.minProteinG,
    targets.targetCalories,
    targets.source,
    JSON.stringify(targets.rationale),
    targets.updatedAt
  );
}

/**
 * Actualiza los objetivos diarios solo si todavía no existen o si su origen es 'auto',
 * validando la condición de forma atómica dentro de la transacción SQLite.
 */
export async function saveDailyTargetsIfAuto(targets: DailyTargets): Promise<boolean> {
  const db = await getDatabase();
  let written = false;
  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ source: string }>(
      `SELECT source FROM daily_targets WHERE id = 1`
    );
    if (!existing || existing.source === 'auto') {
      await db.runAsync(
        `INSERT OR REPLACE INTO daily_targets (
          id, max_saturated_fat_g, max_trans_fat_g, max_sugar_g,
          max_cholesterol_mg, min_fiber_g, min_vitamin_d_mcg, max_sodium_mg, min_protein_g, target_calories,
          source, rationale_json, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        targets.maxSaturatedFatG,
        targets.maxTransFatG,
        targets.maxSugarG,
        targets.maxCholesterolMg,
        targets.minFiberG,
        targets.minVitaminDMcg,
        targets.maxSodiumMg,
        targets.minProteinG,
        targets.targetCalories,
        targets.source,
        JSON.stringify(targets.rationale),
        targets.updatedAt
      );
      written = true;
    }
  });
  return written;
}

// ---- Meal Logs ----

interface MealLogRow {
  id: number;
  logged_at: string;
  date_key: string;
  kind: string;
  name: string;
  brand: string | null;
  image_uri: string | null;
  serving_description: string;
  serving_multiplier: number;
  consumed_grams: number | null;
  nutrients_json: string;
  verdict: string;
  verdict_reason: string;
  recommendation: string;
  ingredients_json: string;
  warnings_json: string;
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapMealRow(row: MealLogRow): MealLog {
  const verdict: TrafficLight =
    row.verdict === 'red' || row.verdict === 'amber' ? row.verdict : 'green';
  const kind: FoodImageKind =
    row.kind === 'label' ? 'label' : row.kind === 'text' ? 'text' : 'dish';
  const parsedNutrients = safeParseJson<Partial<NutritionFacts>>(row.nutrients_json, {});
  return {
    id: row.id,
    loggedAt: row.logged_at,
    dateKey: row.date_key,
    kind,
    name: row.name,
    brand: row.brand,
    imageUri: row.image_uri,
    servingDescription: row.serving_description,
    servingMultiplier: row.serving_multiplier,
    consumedGrams: row.consumed_grams,
    nutrients: { ...EMPTY_NUTRITION, ...parsedNutrients },
    verdict,
    verdictReason: row.verdict_reason,
    recommendation: row.recommendation,
    ingredients: safeParseJson<string[]>(row.ingredients_json, []),
    warnings: safeParseJson<string[]>(row.warnings_json, []),
  };
}

export async function insertMealLog(input: MealLogInput): Promise<MealLog> {
  const db = await getDatabase();
  const result = await db.runAsync(
    `INSERT INTO meal_logs (
      logged_at, date_key, kind, name, brand, image_uri, serving_description,
      serving_multiplier, consumed_grams, nutrients_json, verdict, verdict_reason,
      recommendation, ingredients_json, warnings_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.loggedAt,
    input.dateKey,
    input.kind,
    input.name,
    input.brand,
    input.imageUri,
    input.servingDescription,
    input.servingMultiplier,
    input.consumedGrams,
    JSON.stringify(input.nutrients),
    input.verdict,
    input.verdictReason,
    input.recommendation,
    JSON.stringify(input.ingredients),
    JSON.stringify(input.warnings)
  );
  return {
    ...input,
    id: result.lastInsertRowId,
  };
}

export async function listMealsByDate(dateKey: string): Promise<MealLog[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<MealLogRow>(
    `SELECT * FROM meal_logs WHERE date_key = ? ORDER BY logged_at DESC, id DESC`,
    dateKey
  );
  return rows.map(mapMealRow);
}

export async function listMealsByDateRange(
  startDateKey: string,
  endDateKey: string
): Promise<MealLog[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<MealLogRow>(
    `SELECT * FROM meal_logs WHERE date_key >= ? AND date_key <= ? ORDER BY date_key ASC, logged_at ASC`,
    startDateKey,
    endDateKey
  );
  return rows.map(mapMealRow);
}

export async function getMealById(id: number): Promise<MealLog | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<MealLogRow>(
    `SELECT * FROM meal_logs WHERE id = ?`,
    id
  );
  return row ? mapMealRow(row) : null;
}

export async function deleteMealLog(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM meal_logs WHERE id = ?`, id);
}

export async function getDailySummary(dateKey: string): Promise<DailySummary> {
  const meals = await listMealsByDate(dateKey);
  const totals: NutritionFacts = { ...EMPTY_NUTRITION };
  for (const meal of meals) {
    totals.calories += meal.nutrients.calories;
    totals.totalFatG += meal.nutrients.totalFatG;
    totals.saturatedFatG += meal.nutrients.saturatedFatG;
    totals.transFatG += meal.nutrients.transFatG;
    totals.unsaturatedFatG += meal.nutrients.unsaturatedFatG;
    totals.carbsG += meal.nutrients.carbsG;
    totals.sugarG += meal.nutrients.sugarG;
    totals.addedSugarG += meal.nutrients.addedSugarG ?? 0;
    totals.naturalSugarG += meal.nutrients.naturalSugarG ?? 0;
    totals.fiberG += meal.nutrients.fiberG;
    totals.proteinG += meal.nutrients.proteinG;
    totals.sodiumMg += meal.nutrients.sodiumMg;
    totals.cholesterolMg += meal.nutrients.cholesterolMg;
    totals.vitaminDMcg += meal.nutrients.vitaminDMcg ?? 0;
  }
  return {
    dateKey,
    mealCount: meals.length,
    totals,
  };
}

export async function clearAllUserData(): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.execAsync(`DELETE FROM meal_logs;`);
    await db.execAsync(`DELETE FROM lab_reports;`);
    await db.execAsync(`DELETE FROM daily_targets;`);
    await db.execAsync(`DELETE FROM advisor_messages;`);
    await db.execAsync(`DELETE FROM saved_foods;`);
    await db.runAsync(`DELETE FROM app_settings WHERE key IN ('food_preferences', 'user_profile')`);
  });
}

// ---- Persistent User Physical Profile (weight, height, sex, age) ----

export async function getUserProfile(): Promise<UserProfile> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM app_settings WHERE key = 'user_profile'`
  );
  if (!row) return { ...EMPTY_USER_PROFILE };
  const parsed = safeParseJson<Partial<UserProfile>>(row.value, {});
  return {
    weightKg: typeof parsed.weightKg === 'number' && parsed.weightKg > 0 ? parsed.weightKg : null,
    heightCm: typeof parsed.heightCm === 'number' && parsed.heightCm > 0 ? parsed.heightCm : null,
    sex: parsed.sex === 'male' || parsed.sex === 'female' ? parsed.sex : null,
    age: typeof parsed.age === 'number' && parsed.age > 0 ? parsed.age : null,
    shareWithAI: parsed.shareWithAI !== false,
  };
}

export async function saveUserProfile(profile: UserProfile): Promise<UserProfile> {
  const clean: UserProfile = {
    weightKg: profile.weightKg && profile.weightKg > 0 ? Math.round(profile.weightKg * 10) / 10 : null,
    heightCm: profile.heightCm && profile.heightCm > 0 ? Math.round(profile.heightCm) : null,
    sex: profile.sex === 'male' || profile.sex === 'female' ? profile.sex : null,
    age: profile.age && profile.age > 0 ? Math.round(profile.age) : null,
    shareWithAI: profile.shareWithAI !== false,
  };
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO app_settings (key, value) VALUES ('user_profile', ?)`,
    JSON.stringify(clean)
  );
  return clean;
}

/**
 * Guarda el perfil físico y, si corresponde y los objetivos vigentes son automáticos
 * (o no existen), recalcula y persiste `daily_targets` en la misma transacción SQLite.
 */
export async function saveUserProfileAndSyncTargets(
  profile: UserProfile,
  recalculateIfAuto: boolean,
  computeTargets: (effectiveReport: LabReport | null, savedProfile: UserProfile) => DailyTargets
): Promise<{ profile: UserProfile; updatedTargets: DailyTargets | null }> {
  const clean: UserProfile = {
    weightKg: profile.weightKg && profile.weightKg > 0 ? Math.round(profile.weightKg * 10) / 10 : null,
    heightCm: profile.heightCm && profile.heightCm > 0 ? Math.round(profile.heightCm) : null,
    sex: profile.sex === 'male' || profile.sex === 'female' ? profile.sex : null,
    age: profile.age && profile.age > 0 ? Math.round(profile.age) : null,
    shareWithAI: profile.shareWithAI !== false,
  };
  const db = await getDatabase();
  let updatedTargets: DailyTargets | null = null;
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT OR REPLACE INTO app_settings (key, value) VALUES ('user_profile', ?)`,
      JSON.stringify(clean)
    );
    if (recalculateIfAuto) {
      const existing = await db.getFirstAsync<{ source: string }>(
        `SELECT source FROM daily_targets WHERE id = 1`
      );
      if (!existing || existing.source === 'auto') {
        const rows = await db.getAllAsync<LabReportRow>(
          `SELECT * FROM lab_reports ORDER BY report_date DESC, id DESC`
        );
        const effectiveReport = mergeLatestLabReports(rows.map(mapLabRow));
        const computed = computeTargets(effectiveReport, clean);
        await db.runAsync(
          `INSERT OR REPLACE INTO daily_targets (
            id, max_saturated_fat_g, max_trans_fat_g, max_sugar_g,
            max_cholesterol_mg, min_fiber_g, min_vitamin_d_mcg, max_sodium_mg, min_protein_g, target_calories,
            source, rationale_json, updated_at
          ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          computed.maxSaturatedFatG,
          computed.maxTransFatG,
          computed.maxSugarG,
          computed.maxCholesterolMg,
          computed.minFiberG,
          computed.minVitaminDMcg,
          computed.maxSodiumMg,
          computed.minProteinG,
          computed.targetCalories,
          computed.source,
          JSON.stringify(computed.rationale),
          computed.updatedAt
        );
        updatedTargets = computed;
      }
    }
  });
  return { profile: clean, updatedTargets };
}

// ---- Persistent Food Preferences (dislikes, allergies, tastes) ----

export async function getFoodPreferences(): Promise<string[]> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM app_settings WHERE key = 'food_preferences'`
  );
  if (!row) return [];
  const parsed = safeParseJson<unknown>(row.value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

export async function saveFoodPreferences(prefs: string[]): Promise<string[]> {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const raw of prefs) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO app_settings (key, value) VALUES ('food_preferences', ?)`,
    JSON.stringify(cleaned)
  );
  return cleaned;
}

// ---- Daily Advisor Conversation (auto-resets on new day) ----

interface AdvisorMessageRow {
  id: number;
  date_key: string;
  created_at: string;
  question: string;
  response_json: string;
}

export async function listAdvisorMessagesForDate(dateKey: string): Promise<AdvisorChatEntry[]> {
  const db = await getDatabase();
  // Limpiar automáticamente conversaciones de días anteriores
  await db.runAsync(`DELETE FROM advisor_messages WHERE date_key != ?`, dateKey);
  const rows = await db.getAllAsync<AdvisorMessageRow>(
    `SELECT * FROM advisor_messages WHERE date_key = ? ORDER BY id ASC`,
    dateKey
  );
  return rows.map((row) => ({
    id: row.id,
    dateKey: row.date_key,
    createdAt: row.created_at,
    question: row.question,
    response: safeParseJson<AdvisorResponse>(row.response_json, {
      answer: '',
      verdict: 'green',
      cholesterolNote: '',
      estimatedImpact: null,
      suggestions: [],
      newPreferences: [],
    }),
  }));
}

export async function insertAdvisorMessage(params: {
  dateKey: string;
  question: string;
  response: AdvisorResponse;
}): Promise<AdvisorChatEntry> {
  const db = await getDatabase();
  const createdAt = new Date().toISOString();
  const result = await db.runAsync(
    `INSERT INTO advisor_messages (date_key, created_at, question, response_json) VALUES (?, ?, ?, ?)`,
    params.dateKey,
    createdAt,
    params.question,
    JSON.stringify(params.response)
  );
  return {
    id: result.lastInsertRowId,
    dateKey: params.dateKey,
    createdAt,
    question: params.question,
    response: params.response,
  };
}

export async function clearAdvisorMessagesForDate(dateKey: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM advisor_messages WHERE date_key = ?`, dateKey);
}

// ---- Saved Foods Library (Mis productos) ----

interface SavedFoodRow {
  id: number;
  name: string;
  brand: string | null;
  kind: string;
  serving_description: string;
  serving_grams: number | null;
  nutrients_per_serving_json: string;
  nutrients_per_100g_json: string | null;
  verdict: string;
  verdict_reason: string;
  cholesterol_effect: string;
  cholesterol_note: string;
  recommendation: string;
  image_uri: string | null;
  updated_at: string;
}

function mapSavedFoodRow(row: SavedFoodRow): SavedFood {
  const kind: FoodImageKind =
    row.kind === 'label' ? 'label' : row.kind === 'text' ? 'text' : 'dish';
  const verdict: TrafficLight =
    row.verdict === 'red' || row.verdict === 'amber' ? row.verdict : 'green';
  const cholesterolEffect: CholesterolEffect =
    row.cholesterol_effect === 'helps_lower' ||
    row.cholesterol_effect === 'may_raise' ||
    row.cholesterol_effect === 'unknown'
      ? row.cholesterol_effect
      : 'neutral';
  const perServing = safeParseJson<Partial<NutritionFacts>>(row.nutrients_per_serving_json, {});
  const per100 = row.nutrients_per_100g_json
    ? { ...EMPTY_NUTRITION, ...safeParseJson<Partial<NutritionFacts>>(row.nutrients_per_100g_json, {}) }
    : null;

  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    kind,
    servingDescription: row.serving_description,
    servingGrams: row.serving_grams,
    nutrientsPerServing: { ...EMPTY_NUTRITION, ...perServing },
    nutrientsPer100g: per100,
    verdict,
    verdictReason: row.verdict_reason,
    cholesterolEffect,
    cholesterolNote: row.cholesterol_note,
    recommendation: row.recommendation,
    imageUri: row.image_uri,
    updatedAt: row.updated_at,
  };
}

export async function listSavedFoods(): Promise<SavedFood[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<SavedFoodRow>(
    `SELECT * FROM saved_foods ORDER BY updated_at DESC, id DESC`
  );
  return rows.map(mapSavedFoodRow);
}

export async function insertSavedFood(input: SavedFoodInput): Promise<SavedFood> {
  const db = await getDatabase();
  const updatedAt = new Date().toISOString();
  const result = await db.runAsync(
    `INSERT INTO saved_foods (
      name, brand, kind, serving_description, serving_grams,
      nutrients_per_serving_json, nutrients_per_100g_json,
      verdict, verdict_reason, cholesterol_effect, cholesterol_note,
      recommendation, image_uri, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.name.trim(),
    input.brand?.trim() || null,
    input.kind,
    input.servingDescription.trim() || '1 ración',
    input.servingGrams,
    JSON.stringify(input.nutrientsPerServing),
    input.nutrientsPer100g ? JSON.stringify(input.nutrientsPer100g) : null,
    input.verdict,
    input.verdictReason,
    input.cholesterolEffect,
    input.cholesterolNote,
    input.recommendation,
    input.imageUri,
    updatedAt
  );
  return {
    ...input,
    id: result.lastInsertRowId,
    updatedAt,
  };
}

export async function updateSavedFood(
  id: number,
  patch: Pick<
    SavedFood,
    'name' | 'brand' | 'servingDescription' | 'servingGrams' | 'nutrientsPerServing' | 'nutrientsPer100g'
  >
): Promise<void> {
  const db = await getDatabase();
  const updatedAt = new Date().toISOString();
  await db.runAsync(
    `UPDATE saved_foods
     SET name = ?, brand = ?, serving_description = ?, serving_grams = ?,
         nutrients_per_serving_json = ?, nutrients_per_100g_json = ?, updated_at = ?
     WHERE id = ?`,
    patch.name.trim(),
    patch.brand?.trim() || null,
    patch.servingDescription.trim() || '1 ración',
    patch.servingGrams,
    JSON.stringify(patch.nutrientsPerServing),
    patch.nutrientsPer100g ? JSON.stringify(patch.nutrientsPer100g) : null,
    updatedAt,
    id
  );
}

export async function deleteSavedFood(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM saved_foods WHERE id = ?`, id);
}
