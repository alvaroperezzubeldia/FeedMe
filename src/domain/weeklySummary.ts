import type { DailyTargets, MealLog, NutritionFacts } from '../types/models';
import { EMPTY_NUTRITION } from '../types/models';
import { shiftDateKey } from './dates';
import { scaleNutrition, sumNutritionList } from './nutritionScoring';

export interface WeeklyDaySummary {
  dateKey: string;
  shortDayLabel: string;
  mealCount: number;
  totals: NutritionFacts;
  withinSatFatLimit: boolean;
  withinSugarLimit: boolean;
  metFiberTarget: boolean;
  metVitDTarget: boolean;
}

export interface WeeklySummary {
  startDate: string;
  endDate: string;
  days: WeeklyDaySummary[];
  loggedDaysCount: number;
  totalMeals: number;
  averages: NutritionFacts;
  compliance: {
    satFatDaysOk: number;
    sugarDaysOk: number;
    fiberDaysOk: number;
    vitDDaysOk: number;
  };
  highlights: string[];
}

const SHORT_DAYS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

function getShortDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return SHORT_DAYS_ES[dt.getDay()] ?? '';
}

function buildHighlights(params: {
  loggedDaysCount: number;
  averages: NutritionFacts;
  compliance: WeeklySummary['compliance'];
  targets: DailyTargets;
}): string[] {
  const { loggedDaysCount, averages, compliance, targets } = params;

  if (loggedDaysCount === 0) {
    return [
      'Aún no hay comidas registradas en los últimos 7 días.',
      'Registra tus comidas para analizar tendencias de grasas saturadas, azúcares añadidos, fibra y vitamina D.',
    ];
  }

  const highlights: string[] = [];

  if (compliance.satFatDaysOk === loggedDaysCount) {
    highlights.push(
      `Grasas saturadas bajo control en todos los días registrados (${compliance.satFatDaysOk}/${loggedDaysCount}, media ${averages.saturatedFatG} g/día frente a ≤${targets.maxSaturatedFatG} g).`
    );
  } else if (averages.saturatedFatG <= targets.maxSaturatedFatG) {
    highlights.push(
      `Grasas saturadas dentro del límite en ${compliance.satFatDaysOk}/${loggedDaysCount} días (media ${averages.saturatedFatG} g/día; objetivo ≤${targets.maxSaturatedFatG} g).`
    );
  } else {
    highlights.push(
      `Media de grasas saturadas por encima del límite (${averages.saturatedFatG} g/día frente a ≤${targets.maxSaturatedFatG} g; ${compliance.satFatDaysOk}/${loggedDaysCount} días en objetivo).`
    );
  }

  if (compliance.sugarDaysOk === loggedDaysCount) {
    highlights.push(
      `Azúcares añadidos controlados en ${compliance.sugarDaysOk}/${loggedDaysCount} días (media ${averages.addedSugarG} g/día frente a ≤${targets.maxSugarG} g).`
    );
  } else {
    highlights.push(
      `Azúcares añadidos en objetivo ${compliance.sugarDaysOk}/${loggedDaysCount} días (media ${averages.addedSugarG} g/día; límite ≤${targets.maxSugarG} g).`
    );
  }

  if (compliance.fiberDaysOk === loggedDaysCount) {
    highlights.push(
      `Buen aporte de fibra en todos los días registrados (media ${averages.fiberG} g/día frente a ≥${targets.minFiberG} g).`
    );
  } else if (averages.fiberG < targets.minFiberG) {
    highlights.push(
      `Fibra por debajo de la meta (media ${averages.fiberG} g/día frente a ≥${targets.minFiberG} g; ${compliance.fiberDaysOk}/${loggedDaysCount} días cumplidos).`
    );
  } else {
    highlights.push(
      `Fibra en objetivo ${compliance.fiberDaysOk}/${loggedDaysCount} días (media ${averages.fiberG} g/día; meta ≥${targets.minFiberG} g).`
    );
  }

  if (compliance.vitDDaysOk === loggedDaysCount) {
    highlights.push(
      `Vitamina D cubierta en ${compliance.vitDDaysOk}/${loggedDaysCount} días (media ${averages.vitaminDMcg} µg/día frente a ≥${targets.minVitaminDMcg} µg).`
    );
  } else {
    highlights.push(
      `Vitamina D alcanzada ${compliance.vitDDaysOk}/${loggedDaysCount} días (media ${averages.vitaminDMcg} µg/día; meta ≥${targets.minVitaminDMcg} µg).`
    );
  }

  return highlights;
}

export function computeWeeklySummary(params: {
  endDateKey: string;
  meals: MealLog[];
  targets: DailyTargets;
}): WeeklySummary {
  const { endDateKey, meals, targets } = params;

  const dateKeys: string[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    dateKeys.push(shiftDateKey(endDateKey, offset));
  }

  const validDateSet = new Set(dateKeys);
  const mealsByDate = new Map<string, MealLog[]>();
  for (const meal of meals) {
    if (!validDateSet.has(meal.dateKey)) continue;
    const list = mealsByDate.get(meal.dateKey);
    if (list) {
      list.push(meal);
    } else {
      mealsByDate.set(meal.dateKey, [meal]);
    }
  }

  const days: WeeklyDaySummary[] = dateKeys.map((dateKey) => {
    const dayMeals = mealsByDate.get(dateKey) ?? [];
    const mealCount = dayMeals.length;
    const totals =
      mealCount > 0
        ? sumNutritionList(dayMeals.map((m) => m.nutrients))
        : { ...EMPTY_NUTRITION };

    return {
      dateKey,
      shortDayLabel: getShortDayLabel(dateKey),
      mealCount,
      totals,
      withinSatFatLimit: mealCount > 0 && totals.saturatedFatG <= targets.maxSaturatedFatG,
      withinSugarLimit: mealCount > 0 && (totals.addedSugarG ?? 0) <= targets.maxSugarG,
      metFiberTarget: mealCount > 0 && totals.fiberG >= targets.minFiberG,
      metVitDTarget: mealCount > 0 && (totals.vitaminDMcg ?? 0) >= targets.minVitaminDMcg,
    };
  });

  const loggedDays = days.filter((d) => d.mealCount > 0);
  const loggedDaysCount = loggedDays.length;
  const totalMeals = days.reduce((sum, d) => sum + d.mealCount, 0);

  const averages: NutritionFacts =
    loggedDaysCount > 0
      ? scaleNutrition(
          sumNutritionList(loggedDays.map((d) => d.totals)),
          1 / loggedDaysCount
        )
      : { ...EMPTY_NUTRITION };

  const compliance = {
    satFatDaysOk: loggedDays.filter((d) => d.withinSatFatLimit).length,
    sugarDaysOk: loggedDays.filter((d) => d.withinSugarLimit).length,
    fiberDaysOk: loggedDays.filter((d) => d.metFiberTarget).length,
    vitDDaysOk: loggedDays.filter((d) => d.metVitDTarget).length,
  };

  const highlights = buildHighlights({
    loggedDaysCount,
    averages,
    compliance,
    targets,
  });

  return {
    startDate: dateKeys[0],
    endDate: endDateKey,
    days,
    loggedDaysCount,
    totalMeals,
    averages,
    compliance,
    highlights,
  };
}
