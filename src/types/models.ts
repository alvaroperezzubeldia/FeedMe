export type AIProviderId = 'gemini' | 'openrouter';

export interface AISettings {
  provider: AIProviderId;
  geminiModel: string;
  openRouterModel: string;
}

export type BiologicalSex = 'male' | 'female';

export interface UserProfile {
  weightKg: number | null;
  heightCm: number | null;
  sex: BiologicalSex | null;
  age: number | null;
  /** Si es false, el perfil solo se usa en local (IMC/calorías/HDL) y no se envía en prompts de IA */
  shareWithAI?: boolean;
}

export const EMPTY_USER_PROFILE: UserProfile = {
  weightKg: null,
  heightCm: null,
  sex: null,
  age: null,
  shareWithAI: true,
};

export interface ExtraLabMarker {
  name: string;
  value: number;
  unit: string;
  status: 'low' | 'normal' | 'high';
  dietaryNote: string;
}

export interface LabReport {
  id: number;
  reportDate: string; // YYYY-MM-DD
  totalCholesterol: number | null; // mg/dL
  ldl: number | null; // mg/dL
  hdl: number | null; // mg/dL
  triglycerides: number | null; // mg/dL
  glucose: number | null; // mg/dL
  hba1c: number | null; // %
  vitaminD: number | null; // ng/mL (25-OH Vitamina D)
  extraMarkers: ExtraLabMarker[];
  notes: string;
  createdAt: string;
}

export type LabReportInput = Omit<LabReport, 'id' | 'createdAt'>;

export interface DailyTargets {
  maxSaturatedFatG: number;
  maxTransFatG: number;
  maxSugarG: number;
  maxCholesterolMg: number;
  minFiberG: number;
  minVitaminDMcg: number;
  maxSodiumMg: number;
  minProteinG: number;
  targetCalories: number;
  source: 'auto' | 'manual';
  rationale: string[];
  updatedAt: string;
}

export type FoodScanMode = 'auto' | 'dish' | 'label';
export type FoodImageKind = 'dish' | 'label' | 'text';
export type TrafficLight = 'green' | 'amber' | 'red';
export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type CholesterolEffect = 'helps_lower' | 'neutral' | 'may_raise' | 'unknown';

export interface NutritionFacts {
  calories: number;
  totalFatG: number;
  saturatedFatG: number;
  transFatG: number;
  unsaturatedFatG: number;
  carbsG: number;
  /** Azúcares totales (naturales + añadidos) */
  sugarG: number;
  /** Azúcares añadidos y libres (azúcar de mesa, bollería, zumos, miel, refrescos) */
  addedSugarG: number;
  /** Azúcares naturales intrínsecos (fruta entera, verdura, lácteos sin azúcar) */
  naturalSugarG: number;
  fiberG: number;
  proteinG: number;
  sodiumMg: number;
  cholesterolMg: number;
  vitaminDMcg: number;
}

export interface FoodAnalysisItem {
  name: string;
  servingDescription: string;
  servingGrams: number | null;
  nutrients: NutritionFacts;
  verdict: TrafficLight;
  verdictReason: string;
}

export interface FoodAnalysisResult {
  kind: FoodImageKind;
  name: string;
  brand: string | null;
  servingDescription: string;
  servingGrams: number | null;
  confidence: ConfidenceLevel;
  ingredients: string[];
  nutrientsPerServing: NutritionFacts;
  nutrientsPer100g: NutritionFacts | null;
  verdict: TrafficLight;
  verdictReason: string;
  cholesterolEffect: CholesterolEffect;
  cholesterolNote: string;
  recommendation: string;
  warnings: string[];
  items: FoodAnalysisItem[];
}

export interface MealLog {
  id: number;
  loggedAt: string; // ISO string
  dateKey: string; // YYYY-MM-DD
  kind: FoodImageKind;
  name: string;
  brand: string | null;
  imageUri: string | null;
  servingDescription: string;
  servingMultiplier: number;
  consumedGrams: number | null;
  nutrients: NutritionFacts;
  verdict: TrafficLight;
  verdictReason: string;
  recommendation: string;
  ingredients: string[];
  warnings: string[];
}

export type MealLogInput = Omit<MealLog, 'id'>;

export interface DailySummary {
  dateKey: string;
  mealCount: number;
  totals: NutritionFacts;
}

export interface AdvisorSuggestion {
  title: string;
  portion: string;
  why: string;
  cholesterolEffect: CholesterolEffect;
  nutrients: NutritionFacts;
}

export interface AdvisorResponse {
  answer: string;
  verdict: TrafficLight;
  cholesterolNote: string;
  estimatedImpact: {
    name: string;
    servingDescription: string;
    nutrients: NutritionFacts;
  } | null;
  suggestions: AdvisorSuggestion[];
  newPreferences: string[];
  offTopic?: boolean;
}

export interface AdvisorChatEntry {
  id: number;
  dateKey: string;
  createdAt: string;
  question: string;
  imageUri?: string | null;
  response: AdvisorResponse;
}

export interface SavedFood {
  id: number;
  name: string;
  brand: string | null;
  kind: FoodImageKind;
  servingDescription: string;
  servingGrams: number | null;
  nutrientsPerServing: NutritionFacts;
  nutrientsPer100g: NutritionFacts | null;
  verdict: TrafficLight;
  verdictReason: string;
  cholesterolEffect: CholesterolEffect;
  cholesterolNote: string;
  recommendation: string;
  imageUri: string | null;
  updatedAt: string;
}

export type SavedFoodInput = Omit<SavedFood, 'id' | 'updatedAt'>;

export const EMPTY_NUTRITION: NutritionFacts = {
  calories: 0,
  totalFatG: 0,
  saturatedFatG: 0,
  transFatG: 0,
  unsaturatedFatG: 0,
  carbsG: 0,
  sugarG: 0,
  addedSugarG: 0,
  naturalSugarG: 0,
  fiberG: 0,
  proteinG: 0,
  sodiumMg: 0,
  cholesterolMg: 0,
  vitaminDMcg: 0,
};

export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: 'gemini',
  geminiModel: 'gemini-3.5-flash-lite',
  openRouterModel: 'openrouter/free',
};
