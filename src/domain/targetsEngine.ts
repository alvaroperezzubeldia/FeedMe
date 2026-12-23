import type { BiologicalSex, DailyTargets, LabReport, UserProfile } from '../types/models';

export const DEFAULT_TARGETS: DailyTargets = {
  maxSaturatedFatG: 18,
  maxTransFatG: 0,
  maxSugarG: 25,
  maxCholesterolMg: 250,
  minFiberG: 28,
  minVitaminDMcg: 15,
  maxSodiumMg: 2000,
  minProteinG: 50,
  targetCalories: 2000,
  source: 'auto',
  rationale: [
    'Objetivos cardiovasculares base (aún sin analítica cargada). Sube tu informe de sangre en Analítica para personalizarlos.',
  ],
  updatedAt: new Date(0).toISOString(),
};

export interface BmiResult {
  value: number;
  label: string;
}

/** Mínimo diario de proteínas (g) calculado a partir del peso corporal (OMS 0,8 g/kg). */
export function computeProteinTarget(profile: UserProfile | null | undefined): number {
  return profile?.weightKg ? Math.max(50, Math.round(0.8 * profile.weightKg)) : 50;
}

export function computeBmi(profile: UserProfile | null | undefined): BmiResult | null {
  if (!profile?.weightKg || !profile?.heightCm || profile.heightCm <= 0) return null;
  const meters = profile.heightCm / 100;
  const value = Math.round((profile.weightKg / (meters * meters)) * 10) / 10;
  let label = 'Normopeso';
  if (value < 18.5) label = 'Bajo peso';
  else if (value >= 30) label = 'Obesidad';
  else if (value >= 25) label = 'Sobrepeso';
  return { value, label };
}

/**
 * Estima calorías diarias orientativas (Mifflin-St Jeor × 1.35 actividad ligera).
 */
export function estimateDailyCalories(profile: UserProfile | null | undefined): number | null {
  if (!profile?.weightKg || !profile?.heightCm) return null;
  const age = profile.age ?? 40;
  const sexOffset = profile.sex === 'female' ? -161 : profile.sex === 'male' ? 5 : -78;
  const bmr = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * age + sexOffset;
  const estimated = Math.round((bmr * 1.35) / 50) * 50;
  return Math.min(3200, Math.max(1400, estimated));
}

export function getLowHdlThreshold(sex?: BiologicalSex | null): number {
  return sex === 'female' ? 50 : 45;
}

/**
 * Combina informes ordenados del más reciente al más antiguo para que un informe parcial
 * (p. ej. solo ferritina o solo vitamina D) no borre valores clínicos recientes (como LDL alto)
 * de analíticas anteriores.
 */
export function mergeLatestLabReports(reports: LabReport[]): LabReport | null {
  if (!reports || reports.length === 0) return null;
  if (reports.length === 1) return reports[0];

  const newest = reports[0];
  const pickLatest = <K extends keyof Pick<
    LabReport,
    'totalCholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'glucose' | 'hba1c' | 'vitaminD'
  >>(
    key: K
  ): number | null => {
    for (const r of reports) {
      if (r[key] !== null && r[key] !== undefined) return r[key];
    }
    return null;
  };

  const mergedExtra: LabReport['extraMarkers'] = [];
  const seenExtra = new Set<string>();
  for (const r of reports) {
    for (const m of r.extraMarkers ?? []) {
      const normKey = m.name.trim().toLowerCase();
      if (!normKey || seenExtra.has(normKey)) continue;
      seenExtra.add(normKey);
      mergedExtra.push(m);
    }
  }

  return {
    ...newest,
    totalCholesterol: pickLatest('totalCholesterol'),
    ldl: pickLatest('ldl'),
    hdl: pickLatest('hdl'),
    triglycerides: pickLatest('triglycerides'),
    glucose: pickLatest('glucose'),
    hba1c: pickLatest('hba1c'),
    vitaminD: pickLatest('vitaminD'),
    extraMarkers: mergedExtra,
  };
}

export interface ClinicalPriority {
  id: string;
  label: string;
  severity: 'high' | 'moderate' | 'info';
}

export interface ClinicalFocus {
  priorities: ClinicalPriority[];
  highlightCholesterol: boolean;
  highlightVitaminD: boolean;
  highlightNaturalSugar: boolean;
}

/**
 * Determina qué aspectos de la analítica están alterados y deben destacarse
 * en el panel «Hoy» y en las recomendaciones de la IA.
 */
export function getClinicalFocus(
  report: Pick<
    LabReport,
    'totalCholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'glucose' | 'hba1c' | 'vitaminD' | 'extraMarkers'
  > | null,
  profile?: UserProfile | null
): ClinicalFocus {
  if (!report) {
    return {
      priorities: [],
      highlightCholesterol: true,
      highlightVitaminD: false,
      highlightNaturalSugar: false,
    };
  }

  const priorities: ClinicalPriority[] = [];
  let highlightCholesterol = false;
  let highlightVitaminD = false;
  let highlightNaturalSugar = false;

  if (report.ldl !== null && report.ldl >= 100) {
    highlightCholesterol = true;
    priorities.push({
      id: 'ldl',
      label: `LDL ${report.ldl >= 130 ? 'alto' : 'límite'} (${report.ldl} mg/dL)`,
      severity: report.ldl >= 130 ? 'high' : 'moderate',
    });
  } else if (report.totalCholesterol !== null && report.totalCholesterol >= 200) {
    highlightCholesterol = true;
    priorities.push({
      id: 'total_chol',
      label: `Colesterol total alto (${report.totalCholesterol} mg/dL)`,
      severity: report.totalCholesterol >= 240 ? 'high' : 'moderate',
    });
  }

  const lowHdlThreshold = getLowHdlThreshold(profile?.sex);
  if (report.hdl !== null && report.hdl < lowHdlThreshold) {
    highlightCholesterol = true;
    priorities.push({
      id: 'hdl',
      label: `HDL bajo (${report.hdl} mg/dL)`,
      severity: 'moderate',
    });
  }

  if (report.triglycerides !== null && report.triglycerides >= 150) {
    highlightNaturalSugar = true;
    priorities.push({
      id: 'triglycerides',
      label: `Triglicéridos altos (${report.triglycerides} mg/dL)`,
      severity: report.triglycerides >= 200 ? 'high' : 'moderate',
    });
  }

  if (
    (report.glucose !== null && report.glucose >= 100) ||
    (report.hba1c !== null && report.hba1c >= 5.7)
  ) {
    highlightNaturalSugar = true;
    const isHigh =
      (report.glucose !== null && report.glucose >= 126) ||
      (report.hba1c !== null && report.hba1c >= 6.5);
    priorities.push({
      id: 'glucose',
      label:
        report.hba1c !== null && report.hba1c >= 5.7
          ? `Glucemia / HbA1c (${report.hba1c}%)`
          : `Glucosa elevada (${report.glucose} mg/dL)`,
      severity: isHigh ? 'high' : 'moderate',
    });
  }

  if (report.vitaminD !== null && report.vitaminD < 30) {
    highlightVitaminD = true;
    priorities.push({
      id: 'vitamin_d',
      label: `Vitamina D ${report.vitaminD < 20 ? 'baja' : 'insuficiente'} (${report.vitaminD} ng/mL)`,
      severity: report.vitaminD < 20 ? 'high' : 'moderate',
    });
  }

  for (const extra of report.extraMarkers ?? []) {
    if (extra.status === 'high' || extra.status === 'low') {
      priorities.push({
        id: `extra_${extra.name}`,
        label: `${extra.name} ${extra.status === 'high' ? 'alto' : 'bajo'} (${extra.value} ${extra.unit})`,
        severity: 'moderate',
      });
    }
  }

  return {
    priorities,
    highlightCholesterol,
    highlightVitaminD,
    highlightNaturalSugar,
  };
}

/**
 * Calcula límites diarios orientativos a partir de los biomarcadores del informe de sangre
 * y el perfil físico (peso, altura, sexo, edad).
 */
export function computeTargetsFromLabReport(
  report: Pick<
    LabReport,
    'totalCholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'glucose' | 'hba1c' | 'vitaminD'
  > & { extraMarkers?: LabReport['extraMarkers'] } | null,
  profile?: UserProfile | null
): DailyTargets {
  const now = new Date().toISOString();
  const estimatedCalories = estimateDailyCalories(profile);
  const bmi = computeBmi(profile);

  if (!report) {
    const baseCal = estimatedCalories ?? DEFAULT_TARGETS.targetCalories;
    const baseProtein = computeProteinTarget(profile);
    const rationale = [...DEFAULT_TARGETS.rationale];
    if (estimatedCalories && bmi) {
      rationale.push(
        `Calorías estimadas en ${baseCal} kcal/día según tu perfil físico (IMC ${bmi.value} · ${bmi.label}).`
      );
    }
    return {
      ...DEFAULT_TARGETS,
      targetCalories: baseCal,
      minProteinG: baseProtein,
      rationale,
      updatedAt: now,
    };
  }

  let maxSaturatedFatG = 18;
  const maxTransFatG = 0;
  let maxSugarG = 25;
  let maxCholesterolMg = 250;
  let minFiberG = 28;
  let minVitaminDMcg = 15;
  const maxSodiumMg = 2000;
  const minProteinG = computeProteinTarget(profile);
  const targetCalories = estimatedCalories ?? 2000;
  const rationale: string[] = [];

  if (estimatedCalories && bmi) {
    rationale.push(
      `Perfil físico (IMC ${bmi.value} · ${bmi.label}): referencia calórica estimada en ${targetCalories} kcal/día.`
    );
  }

  // LDL ("colesterol malo")
  if (report.ldl !== null) {
    if (report.ldl >= 160) {
      maxSaturatedFatG = 11;
      maxCholesterolMg = 180;
      minFiberG = 32;
      rationale.push(
        `LDL muy elevado (${report.ldl} mg/dL): grasas saturadas restringidas a ≤11 g/día y fibra subida a ≥32 g/día.`
      );
    } else if (report.ldl >= 130) {
      maxSaturatedFatG = 13;
      maxCholesterolMg = 200;
      minFiberG = 30;
      rationale.push(
        `LDL elevado (${report.ldl} mg/dL): límite estricto de grasas saturadas (≤13 g/día) y colesterol (≤200 mg/día).`
      );
    } else if (report.ldl >= 100) {
      maxSaturatedFatG = 15;
      maxCholesterolMg = 220;
      minFiberG = 28;
      rationale.push(
        `LDL en rango límite (${report.ldl} mg/dL): grasas saturadas limitadas a ≤15 g/día.`
      );
    } else {
      rationale.push(
        `LDL en rango óptimo (${report.ldl} mg/dL): se mantienen límites preventivos equilibrados.`
      );
    }
  } else if (report.totalCholesterol !== null && report.totalCholesterol >= 200) {
    maxSaturatedFatG = Math.min(maxSaturatedFatG, 14);
    maxCholesterolMg = Math.min(maxCholesterolMg, 200);
    minFiberG = Math.max(minFiberG, 30);
    rationale.push(
      `Colesterol total elevado (${report.totalCholesterol} mg/dL): grasas saturadas ajustadas a ≤14 g/día.`
    );
  }

  // Triglicéridos
  if (report.triglycerides !== null) {
    if (report.triglycerides >= 200) {
      maxSugarG = Math.min(maxSugarG, 15);
      rationale.push(
        `Triglicéridos altos (${report.triglycerides} mg/dL): azúcares añadidos limitados a ≤15 g/día y evitar refinados.`
      );
    } else if (report.triglycerides >= 150) {
      maxSugarG = Math.min(maxSugarG, 20);
      rationale.push(
        `Triglicéridos en límite alto (${report.triglycerides} mg/dL): azúcares añadidos limitados a ≤20 g/día.`
      );
    }
  }

  // Glucosa / HbA1c
  if (
    (report.glucose !== null && report.glucose >= 100) ||
    (report.hba1c !== null && report.hba1c >= 5.7)
  ) {
    const strictSugar =
      (report.glucose !== null && report.glucose >= 126) ||
      (report.hba1c !== null && report.hba1c >= 6.5)
        ? 15
        : 20;
    maxSugarG = Math.min(maxSugarG, strictSugar);
    minFiberG = Math.max(minFiberG, 30);
    const markers: string[] = [];
    if (report.glucose !== null && report.glucose >= 100) {
      markers.push(`glucosa ${report.glucose} mg/dL`);
    }
    if (report.hba1c !== null && report.hba1c >= 5.7) {
      markers.push(`HbA1c ${report.hba1c}%`);
    }
    rationale.push(
      `Control glucémico (${markers.join(', ')}): azúcares añadidos limitados a ≤${maxSugarG} g/día y fibra ≥${minFiberG} g/día.`
    );
  }

  // HDL ("colesterol bueno") ajustado por sexo
  const lowHdlThreshold = getLowHdlThreshold(profile?.sex);
  if (report.hdl !== null && report.hdl < lowHdlThreshold) {
    rationale.push(
      `HDL bajo (${report.hdl} mg/dL): prioriza grasas insaturadas saludables (aceite de oliva virgen extra, nueces, pescado azul).`
    );
  }

  // Vitamina D (25-OH Vitamina D, ng/mL)
  if (report.vitaminD !== null) {
    if (report.vitaminD < 20) {
      minVitaminDMcg = 25;
      rationale.push(
        `Vitamina D deficitaria (${report.vitaminD} ng/mL): objetivo subido a ≥25 µg/día (pescado azul, lácteos enriquecidos, setas y sol moderado; consulta suplementación con tu médico).`
      );
    } else if (report.vitaminD < 30) {
      minVitaminDMcg = 20;
      rationale.push(
        `Vitamina D insuficiente (${report.vitaminD} ng/mL): objetivo subido a ≥20 µg/día priorizando pescado azul y alimentos enriquecidos.`
      );
    }
  }

  // Marcadores adicionales alterados del informe
  for (const extra of report.extraMarkers ?? []) {
    if (extra.status === 'high' || extra.status === 'low') {
      const note = extra.dietaryNote ? `: ${extra.dietaryNote}` : '.';
      rationale.push(
        `${extra.name} ${extra.status === 'high' ? 'elevado' : 'bajo'} (${extra.value} ${extra.unit})${note}`
      );
    }
  }

  if (rationale.length === 0) {
    rationale.push(
      'Parámetros de laboratorio dentro de rangos saludables: objetivos de mantenimiento cardiovascular.'
    );
  }

  return {
    maxSaturatedFatG,
    maxTransFatG,
    maxSugarG,
    maxCholesterolMg,
    minFiberG,
    minVitaminDMcg,
    maxSodiumMg,
    minProteinG,
    targetCalories,
    source: 'auto',
    rationale,
    updatedAt: now,
  };
}

export type BiomarkerStatus = 'optimal' | 'borderline' | 'high';

export function classifyBiomarker(
  key: 'totalCholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'glucose' | 'hba1c' | 'vitaminD',
  value: number | null,
  sex?: BiologicalSex | null
): BiomarkerStatus | null {
  if (value === null) return null;
  switch (key) {
    case 'totalCholesterol':
      if (value < 200) return 'optimal';
      if (value < 240) return 'borderline';
      return 'high';
    case 'ldl':
      if (value < 100) return 'optimal';
      if (value < 130) return 'borderline';
      return 'high';
    case 'hdl': {
      const lowLimit = getLowHdlThreshold(sex);
      if (value >= 60) return 'optimal';
      if (value >= lowLimit) return 'borderline';
      return 'high';
    }
    case 'triglycerides':
      if (value < 150) return 'optimal';
      if (value < 200) return 'borderline';
      return 'high';
    case 'glucose':
      if (value < 100) return 'optimal';
      if (value < 126) return 'borderline';
      return 'high';
    case 'hba1c':
      if (value < 5.7) return 'optimal';
      if (value < 6.5) return 'borderline';
      return 'high';
    case 'vitaminD':
      if (value >= 30) return 'optimal';
      if (value >= 20) return 'borderline';
      return 'high';
  }
}
