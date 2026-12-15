import type { DailyTargets, NutritionFacts, TrafficLight } from '../types/models';

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function scaleNutrition(nutrients: NutritionFacts, factor: number): NutritionFacts {
  const safeFactor = Number.isFinite(factor) && factor >= 0 ? factor : 0;
  return {
    calories: Math.round(nutrients.calories * safeFactor),
    totalFatG: round1(nutrients.totalFatG * safeFactor),
    saturatedFatG: round1(nutrients.saturatedFatG * safeFactor),
    transFatG: round1(nutrients.transFatG * safeFactor),
    unsaturatedFatG: round1(nutrients.unsaturatedFatG * safeFactor),
    carbsG: round1(nutrients.carbsG * safeFactor),
    sugarG: round1(nutrients.sugarG * safeFactor),
    addedSugarG: round1((nutrients.addedSugarG ?? 0) * safeFactor),
    naturalSugarG: round1((nutrients.naturalSugarG ?? 0) * safeFactor),
    fiberG: round1(nutrients.fiberG * safeFactor),
    proteinG: round1(nutrients.proteinG * safeFactor),
    sodiumMg: Math.round(nutrients.sodiumMg * safeFactor),
    cholesterolMg: Math.round(nutrients.cholesterolMg * safeFactor),
    vitaminDMcg: round1((nutrients.vitaminDMcg ?? 0) * safeFactor),
  };
}

export function nutritionForGrams(per100g: NutritionFacts, grams: number): NutritionFacts {
  return scaleNutrition(per100g, grams / 100);
}

export function sumNutritionList(list: NutritionFacts[]): NutritionFacts {
  const acc: NutritionFacts = {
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
  for (const n of list) {
    acc.calories += n.calories;
    acc.totalFatG += n.totalFatG;
    acc.saturatedFatG += n.saturatedFatG;
    acc.transFatG += n.transFatG;
    acc.unsaturatedFatG += n.unsaturatedFatG;
    acc.carbsG += n.carbsG;
    acc.sugarG += n.sugarG;
    acc.addedSugarG += n.addedSugarG ?? 0;
    acc.naturalSugarG += n.naturalSugarG ?? 0;
    acc.fiberG += n.fiberG;
    acc.proteinG += n.proteinG;
    acc.sodiumMg += n.sodiumMg;
    acc.cholesterolMg += n.cholesterolMg;
    acc.vitaminDMcg += n.vitaminDMcg ?? 0;
  }
  return {
    calories: Math.round(acc.calories),
    totalFatG: round1(acc.totalFatG),
    saturatedFatG: round1(acc.saturatedFatG),
    transFatG: round1(acc.transFatG),
    unsaturatedFatG: round1(acc.unsaturatedFatG),
    carbsG: round1(acc.carbsG),
    sugarG: round1(acc.sugarG),
    addedSugarG: round1(acc.addedSugarG),
    naturalSugarG: round1(acc.naturalSugarG),
    fiberG: round1(acc.fiberG),
    proteinG: round1(acc.proteinG),
    sodiumMg: Math.round(acc.sodiumMg),
    cholesterolMg: Math.round(acc.cholesterolMg),
    vitaminDMcg: round1(acc.vitaminDMcg),
  };
}

export interface VerdictEvaluation {
  verdict: TrafficLight;
  satFatPct: number;
  sugarPct: number;
  cholesterolPct: number;
  flags: string[];
}

/**
 * Evalúa el impacto de una comida sobre los objetivos diarios del usuario.
 * Combina la ración actual con lo ya consumido en el día si se proporciona `consumedToday`.
 */
export function evaluateMealImpact(
  nutrients: NutritionFacts,
  targets: DailyTargets,
  consumedToday?: NutritionFacts
): VerdictEvaluation {
  const satFatPct =
    targets.maxSaturatedFatG > 0
      ? Math.round((nutrients.saturatedFatG / targets.maxSaturatedFatG) * 100)
      : 0;
  // El límite estricto (OMS/AHA 15-25g) aplica a azúcares añadidos/libres, no a fruta entera
  const effectiveAddedSugar = nutrients.addedSugarG ?? 0;
  const sugarPct =
    targets.maxSugarG > 0
      ? Math.round((effectiveAddedSugar / targets.maxSugarG) * 100)
      : 0;
  const cholesterolPct =
    targets.maxCholesterolMg > 0
      ? Math.round((nutrients.cholesterolMg / targets.maxCholesterolMg) * 100)
      : 0;

  const flags: string[] = [];
  let score: TrafficLight = 'green';

  if (nutrients.transFatG > 0.2) {
    score = 'red';
    flags.push(`Contiene grasas trans (${nutrients.transFatG} g)`);
  }

  if (satFatPct >= 45 || nutrients.saturatedFatG >= 7) {
    score = 'red';
    flags.push(`Grasa saturada alta (${nutrients.saturatedFatG} g = ${satFatPct}% del límite diario)`);
  } else if (satFatPct >= 25 || nutrients.saturatedFatG >= 4) {
    if (score === 'green') score = 'amber';
    flags.push(`Grasa saturada moderada (${nutrients.saturatedFatG} g = ${satFatPct}% del límite)`);
  }

  if (sugarPct >= 50 || effectiveAddedSugar >= 12) {
    score = 'red';
    flags.push(
      `Azúcar añadido elevado (${effectiveAddedSugar} g = ${sugarPct}% del límite diario)`
    );
  } else if (sugarPct >= 25 || effectiveAddedSugar >= 6) {
    if (score === 'green') score = 'amber';
    flags.push(
      `Azúcar añadido moderado (${effectiveAddedSugar} g = ${sugarPct}% del límite)`
    );
  }

  if (cholesterolPct >= 50) {
    if (score === 'green') score = 'amber';
    flags.push(`Colesterol dietético alto (${nutrients.cholesterolMg} mg)`);
  }

  if (consumedToday) {
    const projectedSat = consumedToday.saturatedFatG + nutrients.saturatedFatG;
    if (projectedSat > targets.maxSaturatedFatG && nutrients.saturatedFatG >= 2) {
      if (score === 'green') score = 'amber';
      flags.push(
        `Con esta toma superarías tu límite diario de grasa saturada (${round1(projectedSat)} / ${targets.maxSaturatedFatG} g)`
      );
    }
    const projectedAddedSugar = (consumedToday.addedSugarG ?? 0) + effectiveAddedSugar;
    if (projectedAddedSugar > targets.maxSugarG && effectiveAddedSugar >= 3) {
      if (score === 'green') score = 'amber';
      flags.push(
        `Superarías tu límite diario de azúcar añadido (${round1(projectedAddedSugar)} / ${targets.maxSugarG} g)`
      );
    }
  }

  return {
    verdict: score,
    satFatPct,
    sugarPct,
    cholesterolPct,
    flags,
  };
}
