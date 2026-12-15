import type { DailyTargets, LabReport } from '../types/models';

export const DEFAULT_TARGETS: DailyTargets = {
  maxSaturatedFatG: 18,
  maxTransFatG: 0,
  maxSugarG: 25,
  maxCholesterolMg: 250,
  minFiberG: 28,
  minVitaminDMcg: 15,
  maxSodiumMg: 2000,
  targetCalories: 2000,
  source: 'auto',
  rationale: [
    'Objetivos cardiovasculares base (aún sin analítica cargada). Sube tu informe de sangre en Analítica para personalizarlos.',
  ],
  updatedAt: new Date(0).toISOString(),
};

/**
 * Calcula límites diarios orientativos a partir de los biomarcadores del informe de sangre.
 * Basado en recomendaciones generales de salud cardiovascular (AHA/ESC) enfocadas en lípidos, glucemia y vitamina D.
 */
export function computeTargetsFromLabReport(
  report: Pick<
    LabReport,
    'totalCholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'glucose' | 'hba1c' | 'vitaminD'
  > | null
): DailyTargets {
  const now = new Date().toISOString();
  if (!report) {
    return { ...DEFAULT_TARGETS, updatedAt: now };
  }

  let maxSaturatedFatG = 18;
  const maxTransFatG = 0;
  let maxSugarG = 25;
  let maxCholesterolMg = 250;
  let minFiberG = 28;
  let minVitaminDMcg = 15;
  const maxSodiumMg = 2000;
  const targetCalories = 2000;
  const rationale: string[] = [];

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
        `Triglicéridos altos (${report.triglycerides} mg/dL): azúcares limitados a ≤15 g/día y evitar refinados.`
      );
    } else if (report.triglycerides >= 150) {
      maxSugarG = Math.min(maxSugarG, 20);
      rationale.push(
        `Triglicéridos en límite alto (${report.triglycerides} mg/dL): azúcares limitados a ≤20 g/día.`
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
      `Control glucémico (${markers.join(', ')}): azúcares limitados a ≤${maxSugarG} g/día y fibra ≥${minFiberG} g/día.`
    );
  }

  // HDL ("colesterol bueno")
  if (report.hdl !== null && report.hdl < 45) {
    rationale.push(
      `HDL bajo (${report.hdl} mg/dL): prioriza grasas insaturadas saludables (aceite de oliva virgen extra, nueces, pescado azul).`
    );
  }

  // Vitamina D (25-OH Vitamina D, ng/mL)
  if (report.vitaminD !== null) {
    if (report.vitaminD < 20) {
      minVitaminDMcg = 25;
      rationale.push(
        `Vitamina D deficitaria (${report.vitaminD} ng/mL): objetivo subido a ≥25 µg/día (pescado azul como salmón/sardinas/caballa, lácteos enriquecidos, setas y exposición solar moderada; consulta suplementación con tu médico).`
      );
    } else if (report.vitaminD < 30) {
      minVitaminDMcg = 20;
      rationale.push(
        `Vitamina D insuficiente (${report.vitaminD} ng/mL): objetivo subido a ≥20 µg/día priorizando pescado azul y alimentos enriquecidos.`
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
    targetCalories,
    source: 'auto',
    rationale,
    updatedAt: now,
  };
}

export type BiomarkerStatus = 'optimal' | 'borderline' | 'high';

export function classifyBiomarker(
  key: 'totalCholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'glucose' | 'hba1c' | 'vitaminD',
  value: number | null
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
    case 'hdl':
      if (value >= 60) return 'optimal';
      if (value >= 40) return 'borderline';
      return 'high';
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
