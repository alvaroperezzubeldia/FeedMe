import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearAllUserData,
  deleteLabReport,
  deleteMealLog,
  deleteSavedFood,
  getAISettings,
  getDailyTargets,
  getUserProfile,
  insertLabReport,
  insertMealLog,
  insertSavedFood,
  listLabReports,
  listMealsByDate,
  listSavedFoods,
  saveAISettings,
  saveDailyTargets,
  saveDailyTargetsIfAuto,
  saveUserProfileAndSyncTargets,
  updateSavedFood,
} from '@/src/db/repository';
import { toDateKey } from '@/src/domain/dates';
import {
  computeProteinTarget,
  computeTargetsFromLabReport,
  DEFAULT_TARGETS,
  mergeLatestLabReports,
} from '@/src/domain/targetsEngine';
import { resetAIHealth } from '@/src/services/ai/providerHealth';
import {
  AISettings,
  DEFAULT_AI_SETTINGS,
  DailyTargets,
  EMPTY_NUTRITION,
  EMPTY_USER_PROFILE,
  LabReport,
  LabReportInput,
  MealLog,
  MealLogInput,
  NutritionFacts,
  SavedFood,
  SavedFoodInput,
  UserProfile,
} from '@/src/types/models';

interface FeedMeContextValue {
  ready: boolean;
  selectedDate: string;
  setSelectedDate: (dateKey: string) => void;
  aiSettings: AISettings;
  updateAISettings: (next: AISettings) => Promise<void>;
  userProfile: UserProfile;
  updateUserProfile: (next: UserProfile, recalculateTargets?: boolean) => Promise<void>;
  labReports: LabReport[];
  latestLabReport: LabReport | null;
  addLabReport: (input: LabReportInput, recalculateTargets?: boolean) => Promise<void>;
  removeLabReport: (id: number) => Promise<void>;
  targets: DailyTargets;
  updateTargets: (next: DailyTargets) => Promise<void>;
  recalculateAutoTargets: () => Promise<void>;
  mealsForSelectedDate: MealLog[];
  totalsForSelectedDate: NutritionFacts;
  todayTotals: NutritionFacts;
  addMeal: (input: MealLogInput) => Promise<MealLog>;
  removeMeal: (id: number) => Promise<void>;
  savedFoods: SavedFood[];
  saveProduct: (input: SavedFoodInput) => Promise<SavedFood>;
  editSavedProduct: (
    id: number,
    patch: Pick<
      SavedFood,
      'name' | 'brand' | 'servingDescription' | 'servingGrams' | 'nutrientsPerServing' | 'nutrientsPer100g'
    >
  ) => Promise<void>;
  removeSavedProduct: (id: number) => Promise<void>;
  refreshAll: () => Promise<void>;
  resetAllData: () => Promise<void>;
}

const FeedMeContext = createContext<FeedMeContextValue | null>(null);

function sumMeals(meals: MealLog[]): NutritionFacts {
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
    calories: Math.round(totals.calories),
    totalFatG: Math.round(totals.totalFatG * 10) / 10,
    saturatedFatG: Math.round(totals.saturatedFatG * 10) / 10,
    transFatG: Math.round(totals.transFatG * 10) / 10,
    unsaturatedFatG: Math.round(totals.unsaturatedFatG * 10) / 10,
    carbsG: Math.round(totals.carbsG * 10) / 10,
    sugarG: Math.round(totals.sugarG * 10) / 10,
    addedSugarG: Math.round(totals.addedSugarG * 10) / 10,
    naturalSugarG: Math.round(totals.naturalSugarG * 10) / 10,
    fiberG: Math.round(totals.fiberG * 10) / 10,
    proteinG: Math.round(totals.proteinG * 10) / 10,
    sodiumMg: Math.round(totals.sodiumMg),
    cholesterolMg: Math.round(totals.cholesterolMg),
    vitaminDMcg: Math.round(totals.vitaminDMcg * 10) / 10,
  };
}

export function FeedMeProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(() => toDateKey());
  const [aiSettings, setAISettingsState] = useState<AISettings>(DEFAULT_AI_SETTINGS);
  const [userProfile, setUserProfile] = useState<UserProfile>(EMPTY_USER_PROFILE);
  const [labReports, setLabReports] = useState<LabReport[]>([]);
  const [targets, setTargets] = useState<DailyTargets>(DEFAULT_TARGETS);
  const [mealsForSelectedDate, setMealsForSelectedDate] = useState<MealLog[]>([]);
  const [todayTotals, setTodayTotals] = useState<NutritionFacts>(EMPTY_NUTRITION);
  const [savedFoods, setSavedFoods] = useState<SavedFood[]>([]);
  const clinicalQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  const enqueueClinical = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = clinicalQueueRef.current.then(task, task);
    clinicalQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }, []);

  const loadMeals = useCallback(async (dateKey: string) => {
    const todayKey = toDateKey();
    const [selectedMeals, todayMeals] = await Promise.all([
      listMealsByDate(dateKey),
      dateKey === todayKey ? Promise.resolve(null) : listMealsByDate(todayKey),
    ]);
    setMealsForSelectedDate(selectedMeals);
    setTodayTotals(sumMeals(todayMeals ?? selectedMeals));
  }, []);

  const refreshAll = useCallback(async () => {
    const [settings, profile, reports, savedTargets, foods] = await Promise.all([
      getAISettings(),
      getUserProfile(),
      listLabReports(),
      getDailyTargets(),
      listSavedFoods(),
    ]);
    setAISettingsState(settings);
    setUserProfile(profile);
    setLabReports(reports);
    const effectiveReport = mergeLatestLabReports(reports);

    let activeTargets: DailyTargets = savedTargets ?? computeTargetsFromLabReport(effectiveReport, profile);

    // Si hay fila «auto» previa, puede que min_protein_g valga 50 (valor por defecto
    // de la migración) aunque el perfil tenga un peso que daría más. Se parchea solo
    // ese campo para no pisar los demás valores clínicos ya calculados.
    if (savedTargets?.source === 'auto') {
      const freshProtein = computeProteinTarget(profile);
      if (freshProtein !== savedTargets.minProteinG) {
        const patched: DailyTargets = { ...savedTargets, minProteinG: freshProtein };
        await saveDailyTargets(patched);
        activeTargets = patched;
      }
    }

    setTargets(activeTargets);
    setSavedFoods(foods);
    await loadMeals(selectedDate);
    setReady(true);
  }, [loadMeals, selectedDate]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const updateAISettings = useCallback(async (next: AISettings) => {
    await saveAISettings(next);
    setAISettingsState(next);
    resetAIHealth();
  }, []);

  const updateUserProfile = useCallback(
    async (next: UserProfile, recalculateTargets = true) => {
      await enqueueClinical(async () => {
        const { profile: saved, updatedTargets } = await saveUserProfileAndSyncTargets(
          next,
          recalculateTargets,
          computeTargetsFromLabReport
        );
        setUserProfile(saved);
        if (updatedTargets) {
          setTargets(updatedTargets);
        }
      });
    },
    [enqueueClinical]
  );

  const addLabReport = useCallback(
    async (input: LabReportInput, recalculateTargets = true) => {
      await enqueueClinical(async () => {
        const inserted = await insertLabReport(input);
        const [reports, freshProfile] = await Promise.all([listLabReports(), getUserProfile()]);
        setLabReports(reports);
        if (recalculateTargets) {
          const computed = computeTargetsFromLabReport(
            mergeLatestLabReports(reports),
            freshProfile
          );
          const isNewest = reports[0]?.id === inserted.id;
          if (isNewest) {
            await saveDailyTargets(computed);
            setTargets(computed);
          } else {
            const updated = await saveDailyTargetsIfAuto(computed);
            if (updated) {
              setTargets(computed);
            }
          }
        }
      });
    },
    [enqueueClinical]
  );

  const removeLabReport = useCallback(
    async (id: number) => {
      await enqueueClinical(async () => {
        await deleteLabReport(id);
        const [reports, freshProfile] = await Promise.all([listLabReports(), getUserProfile()]);
        setLabReports(reports);
        const computed = computeTargetsFromLabReport(
          mergeLatestLabReports(reports),
          freshProfile
        );
        const updated = await saveDailyTargetsIfAuto(computed);
        if (updated) {
          setTargets(computed);
        }
      });
    },
    [enqueueClinical]
  );

  const updateTargets = useCallback(
    async (next: DailyTargets) => {
      await enqueueClinical(async () => {
        const stamped: DailyTargets = {
          ...next,
          updatedAt: new Date().toISOString(),
        };
        await saveDailyTargets(stamped);
        setTargets(stamped);
      });
    },
    [enqueueClinical]
  );

  const recalculateAutoTargets = useCallback(async () => {
    await enqueueClinical(async () => {
      const [reports, freshProfile] = await Promise.all([listLabReports(), getUserProfile()]);
      const computed = computeTargetsFromLabReport(
        mergeLatestLabReports(reports),
        freshProfile
      );
      await saveDailyTargets(computed);
      setTargets(computed);
    });
  }, [enqueueClinical]);

  const addMeal = useCallback(
    async (input: MealLogInput) => {
      const saved = await insertMealLog(input);
      try {
        await loadMeals(selectedDate);
      } catch {
        // La escritura ya se completó; evitamos rechazar para no provocar duplicados al reintentar
      }
      return saved;
    },
    [loadMeals, selectedDate]
  );

  const removeMeal = useCallback(
    async (id: number) => {
      await deleteMealLog(id);
      await loadMeals(selectedDate);
    },
    [loadMeals, selectedDate]
  );

  const saveProduct = useCallback(async (input: SavedFoodInput) => {
    const saved = await insertSavedFood(input);
    try {
      const all = await listSavedFoods();
      setSavedFoods(all);
    } catch {
      setSavedFoods((prev) => [saved, ...prev]);
    }
    return saved;
  }, []);

  const editSavedProduct = useCallback(
    async (
      id: number,
      patch: Pick<
        SavedFood,
        'name' | 'brand' | 'servingDescription' | 'servingGrams' | 'nutrientsPerServing' | 'nutrientsPer100g'
      >
    ) => {
      await updateSavedFood(id, patch);
      const all = await listSavedFoods();
      setSavedFoods(all);
    },
    []
  );

  const removeSavedProduct = useCallback(async (id: number) => {
    await deleteSavedFood(id);
    const all = await listSavedFoods();
    setSavedFoods(all);
  }, []);

  const resetAllData = useCallback(async () => {
    await clearAllUserData();
    setUserProfile(EMPTY_USER_PROFILE);
    setLabReports([]);
    setTargets(DEFAULT_TARGETS);
    setMealsForSelectedDate([]);
    setTodayTotals(EMPTY_NUTRITION);
    setSavedFoods([]);
  }, []);

  const totalsForSelectedDate = sumMeals(mealsForSelectedDate);
  const effectiveLabReport = useMemo(() => mergeLatestLabReports(labReports), [labReports]);

  return (
    <FeedMeContext.Provider
      value={{
        ready,
        selectedDate,
        setSelectedDate,
        aiSettings,
        updateAISettings,
        userProfile,
        updateUserProfile,
        labReports,
        latestLabReport: effectiveLabReport,
        addLabReport,
        removeLabReport,
        targets,
        updateTargets,
        recalculateAutoTargets,
        mealsForSelectedDate,
        totalsForSelectedDate,
        todayTotals,
        addMeal,
        removeMeal,
        savedFoods,
        saveProduct,
        editSavedProduct,
        removeSavedProduct,
        refreshAll,
        resetAllData,
      }}>
      {children}
    </FeedMeContext.Provider>
  );
}

export function useFeedMe(): FeedMeContextValue {
  const ctx = useContext(FeedMeContext);
  if (!ctx) {
    throw new Error('useFeedMe debe usarse dentro de FeedMeProvider');
  }
  return ctx;
}
