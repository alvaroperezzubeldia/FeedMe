import type { BiologicalSex, DailyTargets, LabReport, UserProfile } from '../types/models';
import { toDateKey } from './dates';
import { classifyBiomarker, computeBmi, type BiomarkerStatus } from './targetsEngine';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSexSpanish(sex: BiologicalSex | null | undefined): string {
  if (sex === 'male') return 'Hombre';
  if (sex === 'female') return 'Mujer';
  return 'No indicado';
}

function formatBiomarkerCell(
  key: 'totalCholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'glucose' | 'hba1c' | 'vitaminD',
  value: number | null,
  sex?: BiologicalSex | null
): string {
  if (value === null || value === undefined) {
    return '<td class="num muted">—</td>';
  }
  const status: BiomarkerStatus | null = classifyBiomarker(key, value, sex);
  const statusClass =
    status === 'high' ? 'badge-high' : status === 'borderline' ? 'badge-borderline' : 'badge-optimal';
  return `<td class="num"><span class="badge ${statusClass}">${escapeHtml(String(value))}</span></td>`;
}

function formatExtraStatus(status: 'low' | 'normal' | 'high'): { label: string; cls: string } {
  if (status === 'high') return { label: 'Alto', cls: 'badge-high' };
  if (status === 'low') return { label: 'Bajo', cls: 'badge-borderline' };
  return { label: 'Normal', cls: 'badge-optimal' };
}

export function buildLabsPdfHtml(params: {
  reports: LabReport[];
  targets: DailyTargets;
  userProfile?: UserProfile | null;
  generatedAt?: string;
}): string {
  const { reports, targets, userProfile, generatedAt } = params;
  const generatedLabel = escapeHtml(generatedAt ?? toDateKey());
  const bmi = computeBmi(userProfile);

  const weightLabel = userProfile?.weightKg ? `${userProfile.weightKg} kg` : 'No indicado';
  const heightLabel = userProfile?.heightCm ? `${userProfile.heightCm} cm` : 'No indicado';
  const sexLabel = formatSexSpanish(userProfile?.sex);
  const ageLabel = userProfile?.age ? `${userProfile.age} años` : 'No indicado';
  const bmiLabel = bmi ? `${bmi.value} (${bmi.label})` : 'No disponible';

  const targetsSourceLabel = targets.source === 'manual' ? 'Personalizado (manual)' : 'Automático según analítica';

  const rationaleHtml =
    targets.rationale.length > 0
      ? `<ul class="rationale-list">${targets.rationale
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join('')}</ul>`
      : '';

  const reportsRowsHtml =
    reports.length === 0
      ? `<tr><td colspan="9" class="empty-cell">No hay analíticas registradas.</td></tr>`
      : reports
          .map((report) => {
            const notes = report.notes?.trim() ? escapeHtml(report.notes.trim()) : '<span class="muted">—</span>';
            return `<tr>
              <td class="nowrap">${escapeHtml(report.reportDate)}</td>
              ${formatBiomarkerCell('totalCholesterol', report.totalCholesterol, userProfile?.sex)}
              ${formatBiomarkerCell('ldl', report.ldl, userProfile?.sex)}
              ${formatBiomarkerCell('hdl', report.hdl, userProfile?.sex)}
              ${formatBiomarkerCell('triglycerides', report.triglycerides, userProfile?.sex)}
              ${formatBiomarkerCell('glucose', report.glucose, userProfile?.sex)}
              ${formatBiomarkerCell('hba1c', report.hba1c, userProfile?.sex)}
              ${formatBiomarkerCell('vitaminD', report.vitaminD, userProfile?.sex)}
              <td class="notes-cell">${notes}</td>
            </tr>`;
          })
          .join('\n');

  const extraMarkerRows: string[] = [];
  for (const report of reports) {
    for (const marker of report.extraMarkers ?? []) {
      const badge = formatExtraStatus(marker.status);
      const valueText = `${marker.value}${marker.unit ? ` ${marker.unit}` : ''}`;
      const dietaryNote = marker.dietaryNote?.trim()
        ? escapeHtml(marker.dietaryNote.trim())
        : '<span class="muted">—</span>';
      extraMarkerRows.push(`<tr>
        <td class="nowrap">${escapeHtml(report.reportDate)}</td>
        <td><strong>${escapeHtml(marker.name)}</strong></td>
        <td class="num nowrap">${escapeHtml(valueText)}</td>
        <td><span class="badge ${badge.cls}">${badge.label}</span></td>
        <td>${dietaryNote}</td>
      </tr>`);
    }
  }

  const extraMarkersSectionHtml =
    extraMarkerRows.length > 0
      ? `<section class="section">
          <h2>Marcadores adicionales</h2>
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Marcador</th>
                <th class="num">Valor</th>
                <th>Estado</th>
                <th>Nota dietética</th>
              </tr>
            </thead>
            <tbody>
              ${extraMarkerRows.join('\n')}
            </tbody>
          </table>
        </section>`
      : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Informe de Analíticas FeedMe</title>
  <style>
    @page {
      margin: 16mm 14mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #1f2937;
      font-size: 12px;
      line-height: 1.45;
      margin: 0;
      padding: 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #0f766e;
      padding-bottom: 10px;
      margin-bottom: 16px;
    }
    .header h1 {
      margin: 0;
      font-size: 20px;
      color: #0f766e;
    }
    .header .subtitle {
      margin: 2px 0 0;
      font-size: 11px;
      color: #4b5563;
    }
    .header .meta {
      text-align: right;
      font-size: 11px;
      color: #4b5563;
    }
    .section {
      margin-bottom: 18px;
      page-break-inside: avoid;
    }
    .section h2 {
      font-size: 14px;
      color: #111827;
      margin: 0 0 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid #e5e7eb;
    }
    .profile-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
    }
    .stat-card {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 8px 10px;
    }
    .stat-label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: #6b7280;
      margin-bottom: 2px;
    }
    .stat-value {
      font-size: 13px;
      font-weight: 600;
      color: #111827;
    }
    .targets-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 8px;
    }
    .rationale-list {
      margin: 6px 0 0;
      padding-left: 18px;
      color: #374151;
      font-size: 11px;
    }
    .rationale-list li {
      margin-bottom: 3px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    th, td {
      border: 1px solid #e5e7eb;
      padding: 6px 7px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f3f4f6;
      font-weight: 600;
      color: #374151;
    }
    tr {
      page-break-inside: avoid;
    }
    .num {
      text-align: right;
    }
    .nowrap {
      white-space: nowrap;
    }
    .muted {
      color: #9ca3af;
    }
    .notes-cell {
      max-width: 180px;
      word-break: break-word;
    }
    .empty-cell {
      text-align: center;
      color: #6b7280;
      padding: 14px;
    }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 999px;
      font-weight: 600;
      font-size: 10.5px;
    }
    .badge-optimal {
      background: #dcfce7;
      color: #166534;
    }
    .badge-borderline {
      background: #fef3c7;
      color: #92400e;
    }
    .badge-high {
      background: #fee2e2;
      color: #991b1b;
    }
    .footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #e5e7eb;
      font-size: 10px;
      color: #6b7280;
    }
  </style>
</head>
<body>
  <header class="header">
    <div>
      <h1>FeedMe · Informe de Analíticas</h1>
      <p class="subtitle">Resumen de perfil físico, objetivos diarios e historial de biomarcadores</p>
    </div>
    <div class="meta">
      <div><strong>Generado:</strong> ${generatedLabel}</div>
      <div><strong>Informes:</strong> ${reports.length}</div>
    </div>
  </header>

  <section class="section">
    <h2>Perfil físico</h2>
    <div class="profile-grid">
      <div class="stat-card">
        <div class="stat-label">Peso</div>
        <div class="stat-value">${escapeHtml(weightLabel)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Altura</div>
        <div class="stat-value">${escapeHtml(heightLabel)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Sexo</div>
        <div class="stat-value">${escapeHtml(sexLabel)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Edad</div>
        <div class="stat-value">${escapeHtml(ageLabel)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">IMC</div>
        <div class="stat-value">${escapeHtml(bmiLabel)}</div>
      </div>
    </div>
  </section>

  <section class="section">
    <h2>Objetivos diarios actuales (${escapeHtml(targetsSourceLabel)})</h2>
    <div class="targets-grid">
      <div class="stat-card">
        <div class="stat-label">Calorías</div>
        <div class="stat-value">${escapeHtml(String(targets.targetCalories))} kcal</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Grasas saturadas</div>
        <div class="stat-value">&le; ${escapeHtml(String(targets.maxSaturatedFatG))} g</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Grasas trans</div>
        <div class="stat-value">&le; ${escapeHtml(String(targets.maxTransFatG))} g</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Azúcares añadidos</div>
        <div class="stat-value">&le; ${escapeHtml(String(targets.maxSugarG))} g</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Colesterol dietético</div>
        <div class="stat-value">&le; ${escapeHtml(String(targets.maxCholesterolMg))} mg</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Fibra</div>
        <div class="stat-value">&ge; ${escapeHtml(String(targets.minFiberG))} g</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Proteínas</div>
        <div class="stat-value">&ge; ${escapeHtml(String(targets.minProteinG))} g</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Vitamina D</div>
        <div class="stat-value">&ge; ${escapeHtml(String(targets.minVitaminDMcg))} &mu;g</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Sodio</div>
        <div class="stat-value">&le; ${escapeHtml(String(targets.maxSodiumMg))} mg</div>
      </div>
    </div>
    ${rationaleHtml}
  </section>

  <section class="section">
    <h2>Historial de analíticas</h2>
    <table>
      <thead>
        <tr>
          <th>Fecha</th>
          <th class="num">Col. total<br/>(mg/dL)</th>
          <th class="num">LDL<br/>(mg/dL)</th>
          <th class="num">HDL<br/>(mg/dL)</th>
          <th class="num">Triglicéridos<br/>(mg/dL)</th>
          <th class="num">Glucosa<br/>(mg/dL)</th>
          <th class="num">HbA1c<br/>(%)</th>
          <th class="num">Vit. D<br/>(ng/mL)</th>
          <th>Notas</th>
        </tr>
      </thead>
      <tbody>
        ${reportsRowsHtml}
      </tbody>
    </table>
  </section>

  ${extraMarkersSectionHtml}

  <footer class="footer">
    Documento orientativo generado por FeedMe. No sustituye la evaluación ni el diagnóstico de un profesional sanitario.
  </footer>
</body>
</html>`;
}

const trackedPdfUris = new Set<string>();
let clearGeneration = 0;

async function deleteTempPdfUri(uri: string): Promise<void> {
  try {
    const { File } = await import('expo-file-system');
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // El fichero ya puede haber sido eliminado por el sistema operativo
  } finally {
    trackedPdfUris.delete(uri);
  }
}

/**
 * Elimina cualquier PDF temporal de analíticas que siga en caché y cancela
 * la compartición de exportaciones en curso (coordinado con «Borrar datos locales»).
 */
export async function cleanupExportedLabPdfs(): Promise<void> {
  clearGeneration += 1;
  const uris = Array.from(trackedPdfUris);
  await Promise.all(uris.map((uri) => deleteTempPdfUri(uri)));
}

export async function exportLabsToPdf(params: {
  reports: LabReport[];
  targets: DailyTargets;
  userProfile?: UserProfile | null;
}): Promise<{ uri: string; shared: boolean }> {
  const html = buildLabsPdfHtml(params);
  const Print = await import('expo-print');
  const Sharing = await import('expo-sharing');
  const exportGen = clearGeneration;

  const { uri } = await Print.printToFileAsync({ html });
  trackedPdfUris.add(uri);

  let shared = false;
  try {
    if (clearGeneration !== exportGen) {
      throw new Error('Exportación cancelada porque se borraron los datos locales.');
    }
    const available = await Sharing.isAvailableAsync();
    if (available && clearGeneration === exportGen) {
      await Sharing.shareAsync(uri, {
        UTI: '.pdf',
        mimeType: 'application/pdf',
        dialogTitle: 'Exportar analíticas FeedMe',
      });
      shared = true;
    }
    return { uri, shared };
  } finally {
    await deleteTempPdfUri(uri);
  }
}
