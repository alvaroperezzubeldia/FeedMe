import { BiologicalSex, LabReport } from '../types/models';
import { BiomarkerStatus, classifyBiomarker, getLowHdlThreshold } from './targetsEngine';

export type ImprovementDirection = 'lower_is_better' | 'higher_is_better';

export interface BiomarkerPoint {
  reportId: number;
  date: string; // YYYY-MM-DD
  shortLabel: string; // e.g. "Mar 24" or "2024"
  value: number;
  status: BiomarkerStatus;
}

export interface BiomarkerDelta {
  diff: number;
  percent: number | null;
  /** true = mejoría clínica, false = empeoramiento, null = sin cambios o neutro */
  improved: boolean | null;
}

export interface BiomarkerSeries {
  key: string;
  label: string;
  unit: string;
  direction: ImprovementDirection;
  referenceLine: { value: number; label: string } | null;
  /** Puntos ordenados cronológicamente (del más antiguo al más reciente) */
  points: BiomarkerPoint[];
  latestValue: number;
  latestStatus: BiomarkerStatus;
  delta: BiomarkerDelta | null;
  priorityScore: number;
}

const MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export function formatShortLabDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;
  const yearShort = match[1].slice(2);
  const monthIdx = Number(match[2]) - 1;
  const monthLabel = MONTHS_ES[monthIdx] ?? match[2];
  return `${monthLabel} ${yearShort}`;
}

function computeDelta(
  points: BiomarkerPoint[],
  direction: ImprovementDirection
): BiomarkerDelta | null {
  if (points.length < 2) return null;
  const prev = points[points.length - 2].value;
  const curr = points[points.length - 1].value;
  const diff = Math.round((curr - prev) * 100) / 100;
  const percent = prev > 0 ? Math.round(((curr - prev) / prev) * 100) : null;
  let improved: boolean | null = null;
  if (diff !== 0) {
    improved = direction === 'lower_is_better' ? diff < 0 : diff > 0;
  }
  return { diff, percent, improved };
}

type CoreBiomarkerKey =
  | 'ldl'
  | 'totalCholesterol'
  | 'hdl'
  | 'triglycerides'
  | 'vitaminD'
  | 'glucose'
  | 'hba1c';

interface CoreBiomarkerConfig {
  key: CoreBiomarkerKey;
  label: string;
  unit: string;
  direction: ImprovementDirection;
  baseWeight: number;
  getReferenceLine: (sex?: BiologicalSex | null) => { value: number; label: string };
}

const CORE_CONFIGS: CoreBiomarkerConfig[] = [
  {
    key: 'ldl',
    label: 'LDL',
    unit: 'mg/dL',
    direction: 'lower_is_better',
    baseWeight: 100,
    getReferenceLine: () => ({ value: 100, label: 'Óptimo < 100' }),
  },
  {
    key: 'totalCholesterol',
    label: 'Colesterol total',
    unit: 'mg/dL',
    direction: 'lower_is_better',
    baseWeight: 85,
    getReferenceLine: () => ({ value: 200, label: 'Óptimo < 200' }),
  },
  {
    key: 'triglycerides',
    label: 'Triglicéridos',
    unit: 'mg/dL',
    direction: 'lower_is_better',
    baseWeight: 80,
    getReferenceLine: () => ({ value: 150, label: 'Óptimo < 150' }),
  },
  {
    key: 'hdl',
    label: 'HDL',
    unit: 'mg/dL',
    direction: 'higher_is_better',
    baseWeight: 75,
    getReferenceLine: (sex) => {
      const min = getLowHdlThreshold(sex);
      return { value: min, label: `Mín. ≥ ${min}` };
    },
  },
  {
    key: 'vitaminD',
    label: 'Vitamina D',
    unit: 'ng/mL',
    direction: 'higher_is_better',
    baseWeight: 70,
    getReferenceLine: () => ({ value: 30, label: 'Óptimo ≥ 30' }),
  },
  {
    key: 'glucose',
    label: 'Glucosa',
    unit: 'mg/dL',
    direction: 'lower_is_better',
    baseWeight: 65,
    getReferenceLine: () => ({ value: 100, label: 'Óptimo < 100' }),
  },
  {
    key: 'hba1c',
    label: 'HbA1c',
    unit: '%',
    direction: 'lower_is_better',
    baseWeight: 60,
    getReferenceLine: () => ({ value: 5.7, label: 'Óptimo < 5.7%' }),
  },
];

/**
 * Construye series cronológicas (antiguo → reciente) para los parámetros más importantes
 * presentes en el historial de analíticas, ordenándolos por relevancia clínica y disponibilidad
 * de histórico para graficar su evolución.
 */
export function buildLabEvolutionSeries(
  reports: LabReport[],
  sex?: BiologicalSex | null
): BiomarkerSeries[] {
  if (!reports || reports.length === 0) return [];

  // Orden cronológico ascendente (del más antiguo al más reciente)
  const chronological = [...reports].sort((a, b) => {
    const dateCmp = a.reportDate.localeCompare(b.reportDate);
    return dateCmp !== 0 ? dateCmp : a.id - b.id;
  });

  const seriesList: BiomarkerSeries[] = [];

  for (const cfg of CORE_CONFIGS) {
    const points: BiomarkerPoint[] = [];
    for (const report of chronological) {
      const val = report[cfg.key];
      if (val === null || val === undefined) continue;
      const status = classifyBiomarker(cfg.key, val, sex) ?? 'optimal';
      points.push({
        reportId: report.id,
        date: report.reportDate,
        shortLabel: formatShortLabDate(report.reportDate),
        value: val,
        status,
      });
    }
    if (points.length === 0) continue;

    const latest = points[points.length - 1];
    const alteredBoost =
      latest.status === 'high' ? 60 : latest.status === 'borderline' ? 30 : 0;
    const historyBoost = points.length >= 2 ? 40 : 0;

    seriesList.push({
      key: cfg.key,
      label: cfg.label,
      unit: cfg.unit,
      direction: cfg.direction,
      referenceLine: cfg.getReferenceLine(sex),
      points,
      latestValue: latest.value,
      latestStatus: latest.status,
      delta: computeDelta(points, cfg.direction),
      priorityScore: cfg.baseWeight + alteredBoost + historyBoost,
    });
  }

  // Marcadores adicionales (extraMarkers) agrupados por nombre normalizado
  const extraGroups = new Map<
    string,
    { label: string; unit: string; points: BiomarkerPoint[]; latestRawStatus: 'low' | 'normal' | 'high' }
  >();

  for (const report of chronological) {
    for (const m of report.extraMarkers ?? []) {
      const normKey = m.name.trim().toLowerCase();
      if (!normKey) continue;
      const status: BiomarkerStatus =
        m.status === 'high' || m.status === 'low' ? 'high' : 'optimal';
      const existing = extraGroups.get(normKey);
      const point: BiomarkerPoint = {
        reportId: report.id,
        date: report.reportDate,
        shortLabel: formatShortLabDate(report.reportDate),
        value: m.value,
        status,
      };
      if (existing) {
        existing.points.push(point);
        if (m.unit) existing.unit = m.unit;
        existing.latestRawStatus = m.status;
      } else {
        extraGroups.set(normKey, {
          label: m.name.trim(),
          unit: m.unit.trim(),
          points: [point],
          latestRawStatus: m.status,
        });
      }
    }
  }

  for (const [normKey, group] of extraGroups.entries()) {
    const latest = group.points[group.points.length - 1];
    const direction: ImprovementDirection =
      group.latestRawStatus === 'low' ? 'higher_is_better' : 'lower_is_better';
    const alteredBoost = latest.status === 'high' ? 50 : 0;
    const historyBoost = group.points.length >= 2 ? 35 : 0;

    seriesList.push({
      key: `extra_${normKey}`,
      label: group.label,
      unit: group.unit,
      direction,
      referenceLine: null,
      points: group.points,
      latestValue: latest.value,
      latestStatus: latest.status,
      delta: computeDelta(group.points, direction),
      priorityScore: 45 + alteredBoost + historyBoost,
    });
  }

  return seriesList.sort((a, b) => b.priorityScore - a.priorityScore);
}
