import assert from 'node:assert/strict';
import test from 'node:test';

import { buildLabsPdfHtml } from '../src/domain/labPdfExport';
import {
  evaluateMealImpact,
  nutritionForGrams,
  scaleNutrition,
  sumNutritionList,
} from '../src/domain/nutritionScoring';
import {
  classifyBiomarker,
  computeBmi,
  computeTargetsFromLabReport,
  estimateDailyCalories,
  getClinicalFocus,
  mergeLatestLabReports,
} from '../src/domain/targetsEngine';
import { computeWeeklySummary } from '../src/domain/weeklySummary';
import {
  extractJsonFromText,
  parseAdvisorResponse,
  parseBloodReportResponse,
  parseFoodAnalysisResponse,
} from '../src/services/ai/parsers';
import { EMPTY_NUTRITION, type LabReport, type MealLog } from '../src/types/models';

test('computeTargetsFromLabReport restringe grasas saturadas con LDL elevado y sube Vitamina D si está baja', () => {
  const targets = computeTargetsFromLabReport({
    totalCholesterol: 245,
    ldl: 168,
    hdl: 42,
    triglycerides: 130,
    glucose: 92,
    hba1c: null,
    vitaminD: 16,
  });

  assert.equal(targets.maxSaturatedFatG, 11);
  assert.equal(targets.maxCholesterolMg, 180);
  assert.equal(targets.minFiberG, 32);
  assert.equal(targets.minVitaminDMcg, 25);
  assert.ok(targets.rationale.some((r) => r.includes('LDL muy elevado')));
  assert.ok(targets.rationale.some((r) => r.includes('HDL bajo')));
  assert.ok(targets.rationale.some((r) => r.includes('Vitamina D deficitaria')));
});

test('computeTargetsFromLabReport restringe azúcares con triglicéridos o glucosa altos', () => {
  const targets = computeTargetsFromLabReport({
    totalCholesterol: 195,
    ldl: 112,
    hdl: 55,
    triglycerides: 215,
    glucose: 108,
    hba1c: 5.9,
    vitaminD: 24,
  });

  assert.equal(targets.maxSaturatedFatG, 15);
  assert.equal(targets.maxSugarG, 15);
  assert.equal(targets.minFiberG, 30);
  assert.equal(targets.minVitaminDMcg, 20);
});

test('classifyBiomarker clasifica LDL, HDL y Vitamina D correctamente', () => {
  assert.equal(classifyBiomarker('ldl', 90), 'optimal');
  assert.equal(classifyBiomarker('ldl', 115), 'borderline');
  assert.equal(classifyBiomarker('ldl', 150), 'high');

  assert.equal(classifyBiomarker('hdl', 65), 'optimal');
  assert.equal(classifyBiomarker('hdl', 45), 'borderline');
  assert.equal(classifyBiomarker('hdl', 35), 'high');

  assert.equal(classifyBiomarker('vitaminD', 35), 'optimal');
  assert.equal(classifyBiomarker('vitaminD', 24), 'borderline');
  assert.equal(classifyBiomarker('vitaminD', 14), 'high');
});

test('nutritionForGrams y scaleNutrition recalculan nutrientes con precisión', () => {
  const per100g = {
    ...EMPTY_NUTRITION,
    calories: 480,
    totalFatG: 22,
    saturatedFatG: 10,
    sugarG: 28,
    fiberG: 4,
    proteinG: 6,
  };

  const for30g = nutritionForGrams(per100g, 30);
  assert.equal(for30g.calories, 144);
  assert.equal(for30g.saturatedFatG, 3);
  assert.equal(for30g.sugarG, 8.4);

  const half = scaleNutrition(for30g, 0.5);
  assert.equal(half.saturatedFatG, 1.5);
  assert.equal(half.sugarG, 4.2);
});

test('evaluateMealImpact marca en rojo grasas trans y exceso de saturadas', () => {
  const targets = computeTargetsFromLabReport({
    totalCholesterol: 230,
    ldl: 145,
    hdl: 50,
    triglycerides: 140,
    glucose: 90,
    hba1c: null,
    vitaminD: 18,
  });

  const healthy = evaluateMealImpact(
    { ...EMPTY_NUTRITION, saturatedFatG: 1.5, sugarG: 2, fiberG: 7 },
    targets
  );
  assert.equal(healthy.verdict, 'green');

  const highSat = evaluateMealImpact(
    { ...EMPTY_NUTRITION, saturatedFatG: 8, sugarG: 3 },
    targets
  );
  assert.equal(highSat.verdict, 'red');
  assert.ok(highSat.satFatPct >= 60);

  const withTrans = evaluateMealImpact(
    { ...EMPTY_NUTRITION, saturatedFatG: 1, transFatG: 0.8 },
    targets
  );
  assert.equal(withTrans.verdict, 'red');

  // Un plátano entero (azúcar natural 14g, añadido 0g) no debe penalizar el límite de añadidos
  const banana = evaluateMealImpact(
    { ...EMPTY_NUTRITION, sugarG: 14, naturalSugarG: 14, addedSugarG: 0, fiberG: 3 },
    targets
  );
  assert.equal(banana.verdict, 'green');
  assert.equal(banana.sugarPct, 0);

  // Un producto con 14g de azúcar añadido sí debe marcar en rojo
  const pastry = evaluateMealImpact(
    { ...EMPTY_NUTRITION, sugarG: 14, naturalSugarG: 0, addedSugarG: 14 },
    targets
  );
  assert.equal(pastry.verdict, 'red');
});

test('parseFoodAnalysisResponse interpreta JSON envuelto en markdown para etiquetas', () => {
  const raw = `Aquí tienes el resultado:
\`\`\`json
{
  "kind": "label",
  "name": "Galletas integrales",
  "brand": "Marca Demo",
  "servingDescription": "4 galletas (40 g)",
  "servingGrams": 40,
  "confidence": "high",
  "ingredients": ["harina integral", "aceite de girasol", "azúcar"],
  "nutrientsPerServing": {
    "calories": 180,
    "totalFatG": "7,2",
    "saturatedFatG": 1.2,
    "transFatG": 0,
    "unsaturatedFatG": 6,
    "carbsG": 24,
    "sugarG": 6.4,
    "fiberG": 3.2,
    "proteinG": 3,
    "sodiumMg": 120,
    "cholesterolMg": 0
  },
  "nutrientsPer100g": {
    "calories": 450,
    "totalFatG": 18,
    "saturatedFatG": 3,
    "transFatG": 0,
    "unsaturatedFatG": 15,
    "carbsG": 60,
    "sugarG": 16,
    "fiberG": 8,
    "proteinG": 7.5,
    "sodiumMg": 300,
    "cholesterolMg": 0
  },
  "verdict": "amber",
  "verdictReason": "Moderado en azúcar, bajo en saturadas.",
  "recommendation": "Limita la toma a 2-3 galletas.",
  "warnings": ["Contiene azúcar añadido"]
}
\`\`\``;

  const parsed = parseFoodAnalysisResponse(raw);
  assert.equal(parsed.kind, 'label');
  assert.equal(parsed.name, 'Galletas integrales');
  assert.equal(parsed.nutrientsPerServing.totalFatG, 7.2);
  assert.equal(parsed.nutrientsPer100g?.sugarG, 16);
  assert.equal(parsed.verdict, 'amber');
});

test('parseBloodReportResponse extrae valores numéricos, vitamina D y maneja nulls', () => {
  const raw = JSON.stringify({
    reportDate: '2026-11-20',
    totalCholesterol: 235,
    ldl: '154',
    hdl: 48,
    triglycerides: 162,
    glucose: 95,
    hba1c: null,
    vitaminD: '17,5',
    notes: 'LDL elevado y vitamina D baja.',
  });

  const report = parseBloodReportResponse(raw);
  assert.equal(report.reportDate, '2026-11-20');
  assert.equal(report.ldl, 154);
  assert.equal(report.hba1c, null);
  assert.equal(report.vitaminD, 17.5);
  assert.equal(report.notes, 'LDL elevado y vitamina D baja.');
});

test('extractJsonFromText falla con texto sin JSON', () => {
  assert.throws(() => extractJsonFromText('no hay json aqui'));
});

test('parseFoodAnalysisResponse desglosa menús con múltiples alimentos y sumNutritionList suma bien', () => {
  const raw = JSON.stringify({
    kind: 'text',
    name: 'Menú del día',
    brand: null,
    servingDescription: '1 menú completo',
    servingGrams: 550,
    confidence: 'medium',
    ingredients: ['salmón', 'ensalada', 'yogur desnatado'],
    nutrientsPerServing: { ...EMPTY_NUTRITION, calories: 470, saturatedFatG: 3.5, vitaminDMcg: 11 },
    nutrientsPer100g: null,
    verdict: 'green',
    verdictReason: 'Buena combinación baja en saturadas y rica en vitamina D.',
    recommendation: 'Excelente opción para tu colesterol y vitamina D.',
    warnings: [],
    items: [
      {
        name: 'Salmón a la plancha',
        servingDescription: '150 g',
        servingGrams: 150,
        nutrients: { ...EMPTY_NUTRITION, calories: 310, saturatedFatG: 2.8, vitaminDMcg: 11 },
        verdict: 'green',
        verdictReason: 'Rico en omega-3 y vitamina D.',
      },
      {
        name: 'Yogur natural desnatado',
        servingDescription: '125 g',
        servingGrams: 125,
        nutrients: { ...EMPTY_NUTRITION, calories: 60, saturatedFatG: 0.2, sugarG: 5 },
        verdict: 'green',
        verdictReason: 'Bajo en grasas saturadas.',
      },
    ],
  });

  const parsed = parseFoodAnalysisResponse(raw);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].name, 'Salmón a la plancha');
  assert.equal(parsed.items[0].nutrients.vitaminDMcg, 11);

  const totals = sumNutritionList(parsed.items.map((i) => i.nutrients));
  assert.equal(totals.calories, 370);
  assert.equal(totals.saturatedFatG, 3);
  assert.equal(totals.vitaminDMcg, 11);
});

test('parseAdvisorResponse interpreta impacto estimado y sugerencias', () => {
  const raw = JSON.stringify({
    answer: 'Encaja bien en tu cena y te ayuda a completar la vitamina D.',
    verdict: 'green',
    cholesterolNote: 'El pescado azul aporta omega-3 favorable para el perfil lipídico.',
    estimatedImpact: {
      name: 'Tortilla francesa con atún',
      servingDescription: '2 huevos + 1 lata al natural',
      nutrients: { ...EMPTY_NUTRITION, calories: 250, saturatedFatG: 3.1, vitaminDMcg: 3.2 },
    },
    suggestions: [
      {
        title: 'Sardinas a la plancha con ensalada',
        portion: '150 g',
        why: 'Rico en vitamina D y bajo en grasas saturadas.',
        cholesterolEffect: 'helps_lower',
        nutrients: { ...EMPTY_NUTRITION, calories: 290, saturatedFatG: 2.5, vitaminDMcg: 12 },
      },
    ],
    newPreferences: ['No le gustan las sardinas'],
  });

  const parsed = parseAdvisorResponse(raw);
  assert.equal(parsed.verdict, 'green');
  assert.equal(parsed.estimatedImpact?.name, 'Tortilla francesa con atún');
  assert.equal(parsed.suggestions.length, 1);
  assert.equal(parsed.suggestions[0].cholesterolEffect, 'helps_lower');
  assert.equal(parsed.suggestions[0].nutrients.vitaminDMcg, 12);
  assert.equal(parsed.newPreferences[0], 'No le gustan las sardinas');
  assert.equal(parsed.offTopic, false);

  const offTopicParsed = parseAdvisorResponse(
    JSON.stringify({
      offTopic: true,
      answer: 'Solo puedo ayudarte con nutrición.',
      cholesterolNote: 'no deberia salir',
      suggestions: [{ title: 'algo', portion: '1', why: '', nutrients: EMPTY_NUTRITION }],
    })
  );
  assert.equal(offTopicParsed.offTopic, true);
  assert.equal(offTopicParsed.suggestions.length, 0);
  assert.equal(offTopicParsed.cholesterolNote, '');
});

test('computeBmi, estimateDailyCalories y getClinicalFocus adaptan prioridades a la analítica', () => {
  const profile = { weightKg: 76, heightCm: 176, sex: 'male' as const, age: 40 };
  const bmi = computeBmi(profile);
  assert.equal(bmi?.value, 24.5);
  assert.equal(bmi?.label, 'Normopeso');

  const kcal = estimateDailyCalories(profile);
  assert.ok(kcal !== null && kcal >= 2000 && kcal <= 2600);

  const focusWithNormalVitD = getClinicalFocus(
    {
      totalCholesterol: 235,
      ldl: 152,
      hdl: 48,
      triglycerides: 110,
      glucose: 90,
      hba1c: null,
      vitaminD: 38,
      extraMarkers: [
        { name: 'Ácido úrico', value: 7.8, unit: 'mg/dL', status: 'high', dietaryNote: '' },
      ],
    },
    profile
  );
  assert.equal(focusWithNormalVitD.highlightCholesterol, true);
  assert.equal(focusWithNormalVitD.highlightVitaminD, false);
  assert.equal(focusWithNormalVitD.highlightNaturalSugar, false);
  assert.ok(focusWithNormalVitD.priorities.some((p) => p.label.includes('Ácido úrico')));

  const parsedReport = parseBloodReportResponse(
    JSON.stringify({
      reportDate: '2026-12-10',
      totalCholesterol: 210,
      ldl: 135,
      hdl: 50,
      triglycerides: 120,
      glucose: 92,
      hba1c: null,
      vitaminD: 19,
      extraMarkers: [
        {
          name: 'Ferritina',
          value: '18',
          unit: 'ng/mL',
          status: 'low',
          dietaryNote: 'Priorizar hierro con vitamina C',
        },
      ],
      notes: 'LDL alto y ferritina baja',
    })
  );
  assert.equal(parsedReport.extraMarkers.length, 1);
  assert.equal(parsedReport.extraMarkers[0].name, 'Ferritina');
  assert.equal(parsedReport.extraMarkers[0].value, 18);
});

test('HDL bajo unificado, mergeLatestLabReports conserva prioridades previas y parser preserva decimales y descarta texto', () => {
  const maleProfile = { weightKg: 76, heightCm: 176, sex: 'male' as const, age: 40 };

  // Hombre con HDL 42 mg/dL debe ser HDL bajo de forma coherente en las 3 funciones
  assert.equal(classifyBiomarker('hdl', 42, 'male'), 'high');
  const focus = getClinicalFocus(
    {
      totalCholesterol: 185,
      ldl: 95,
      hdl: 42,
      triglycerides: 110,
      glucose: 90,
      hba1c: null,
      vitaminD: 35,
      extraMarkers: [],
    },
    maleProfile
  );
  assert.equal(focus.highlightCholesterol, true);
  assert.ok(focus.priorities.some((p) => p.id === 'hdl'));

  const targets = computeTargetsFromLabReport(
    {
      totalCholesterol: 185,
      ldl: 95,
      hdl: 42,
      triglycerides: 110,
      glucose: 90,
      hba1c: null,
      vitaminD: 35,
    },
    maleProfile
  );
  assert.ok(targets.rationale.some((r) => r.includes('HDL bajo')));

  // Un informe parcial reciente con solo ferritina no borra un LDL elevado anterior
  const merged = mergeLatestLabReports([
    {
      id: 2,
      reportDate: '2026-12-16',
      totalCholesterol: null,
      ldl: null,
      hdl: null,
      triglycerides: null,
      glucose: null,
      hba1c: null,
      vitaminD: null,
      extraMarkers: [{ name: 'Ferritina', value: 14, unit: 'ng/mL', status: 'low', dietaryNote: '' }],
      notes: 'Solo ferritina',
      createdAt: '2026-12-16T10:00:00Z',
    },
    {
      id: 1,
      reportDate: '2026-11-10',
      totalCholesterol: 240,
      ldl: 158,
      hdl: 48,
      triglycerides: 120,
      glucose: 92,
      hba1c: null,
      vitaminD: 22,
      extraMarkers: [],
      notes: 'Completa',
      createdAt: '2026-11-10T10:00:00Z',
    },
  ]);
  assert.equal(merged?.ldl, 158);
  assert.equal(merged?.extraMarkers.length, 1);
  assert.equal(merged?.extraMarkers[0].name, 'Ferritina');

  // Parser descarta "No disponible", conserva 0 y conserva decimales exactos en extraMarkers
  const parsed = parseBloodReportResponse(
    JSON.stringify({
      reportDate: '2026-12-16',
      totalCholesterol: 'No disponible',
      ldl: '0',
      hdl: null,
      triglycerides: null,
      glucose: null,
      hba1c: null,
      vitaminD: null,
      extraMarkers: [
        { name: 'Creatinina', value: '0,87', unit: 'mg/dL', status: 'normal', dietaryNote: '' },
        { name: 'TSH', value: 2.45, unit: 'mUI/L', status: 'normal', dietaryNote: '' },
        { name: 'Inválido', value: 'No disponible', unit: 'mg/dL', status: 'normal', dietaryNote: '' },
        { name: 'Cero', value: '0', unit: 'mg/dL', status: 'normal', dietaryNote: '' },
      ],
      notes: '',
    })
  );
  assert.equal(parsed.totalCholesterol, null);
  assert.equal(parsed.ldl, 0);
  assert.equal(parsed.extraMarkers.length, 3);
  assert.equal(parsed.extraMarkers[0].value, 0.87);
  assert.equal(parsed.extraMarkers[1].value, 2.45);
  assert.equal(parsed.extraMarkers[2].value, 0);
});

function makeTestMeal(id: number, dateKey: string, nutrients: Partial<typeof EMPTY_NUTRITION>): MealLog {
  return {
    id,
    loggedAt: `${dateKey}T13:00:00.000Z`,
    dateKey,
    kind: 'dish',
    name: `Comida ${id}`,
    brand: null,
    imageUri: null,
    servingDescription: '1 ración',
    servingMultiplier: 1,
    consumedGrams: 300,
    nutrients: { ...EMPTY_NUTRITION, ...nutrients },
    verdict: 'green',
    verdictReason: '',
    recommendation: '',
    ingredients: [],
    warnings: [],
  };
}

test('computeWeeklySummary construye ventana de 7 días, promedios sobre días registrados y cumplimiento', () => {
  const targets = computeTargetsFromLabReport({
    totalCholesterol: 230,
    ldl: 145,
    hdl: 50,
    triglycerides: 130,
    glucose: 92,
    hba1c: null,
    vitaminD: 22,
  });
  // targets: maxSaturatedFatG=13, maxSugarG=25, minFiberG=30, minVitaminDMcg=20

  const meals: MealLog[] = [
    // Fuera de la ventana (debe ignorarse)
    makeTestMeal(1, '2026-12-20', { calories: 999, saturatedFatG: 50 }),
    // Día 1 dentro de la ventana: 2026-12-21 (cumple todo)
    makeTestMeal(2, '2026-12-21', {
      calories: 600,
      saturatedFatG: 4,
      addedSugarG: 5,
      sugarG: 12,
      fiberG: 18,
      vitaminDMcg: 12,
    }),
    makeTestMeal(3, '2026-12-21', {
      calories: 800,
      saturatedFatG: 6,
      addedSugarG: 5,
      sugarG: 10,
      fiberG: 14,
      vitaminDMcg: 10,
    }),
    // Día 2 registrado: 2026-12-27 (excede saturadas y azúcar, cumple fibra, no vit D)
    makeTestMeal(4, '2026-12-27', {
      calories: 1800,
      saturatedFatG: 20,
      addedSugarG: 30,
      sugarG: 35,
      fiberG: 30,
      vitaminDMcg: 8,
    }),
  ];

  const summary = computeWeeklySummary({
    endDateKey: '2026-12-27',
    meals,
    targets,
  });

  assert.equal(summary.startDate, '2026-12-21');
  assert.equal(summary.endDate, '2026-12-27');
  assert.equal(summary.days.length, 7);
  assert.equal(summary.days[0].dateKey, '2026-12-21');
  assert.equal(summary.days[6].dateKey, '2026-12-27');
  assert.equal(summary.loggedDaysCount, 2);
  assert.equal(summary.totalMeals, 3);

  // Promedios sobre 2 días registrados:
  // calories: (1400 + 1800) / 2 = 1600
  // saturatedFatG: (10 + 20) / 2 = 15
  // addedSugarG: (10 + 30) / 2 = 20
  // fiberG: (32 + 30) / 2 = 31
  // vitaminDMcg: (22 + 8) / 2 = 15
  assert.equal(summary.averages.calories, 1600);
  assert.equal(summary.averages.saturatedFatG, 15);
  assert.equal(summary.averages.addedSugarG, 20);
  assert.equal(summary.averages.fiberG, 31);
  assert.equal(summary.averages.vitaminDMcg, 15);

  // Cumplimiento por día
  assert.equal(summary.days[0].withinSatFatLimit, true);
  assert.equal(summary.days[0].withinSugarLimit, true);
  assert.equal(summary.days[0].metFiberTarget, true);
  assert.equal(summary.days[0].metVitDTarget, true);

  assert.equal(summary.days[6].withinSatFatLimit, false);
  assert.equal(summary.days[6].withinSugarLimit, false);
  assert.equal(summary.days[6].metFiberTarget, true);
  assert.equal(summary.days[6].metVitDTarget, false);

  // Día sin comidas no cuenta como cumplido
  assert.equal(summary.days[2].mealCount, 0);
  assert.equal(summary.days[2].withinSatFatLimit, false);

  assert.equal(summary.compliance.satFatDaysOk, 1);
  assert.equal(summary.compliance.sugarDaysOk, 1);
  assert.equal(summary.compliance.fiberDaysOk, 2);
  assert.equal(summary.compliance.vitDDaysOk, 1);

  assert.ok(summary.highlights.length >= 2 && summary.highlights.length <= 4);
});

test('computeWeeklySummary maneja una semana vacía sin comidas', () => {
  const targets = computeTargetsFromLabReport(null);
  const summary = computeWeeklySummary({
    endDateKey: '2026-12-27',
    meals: [],
    targets,
  });

  assert.equal(summary.days.length, 7);
  assert.equal(summary.loggedDaysCount, 0);
  assert.equal(summary.totalMeals, 0);
  assert.equal(summary.averages.calories, 0);
  assert.equal(summary.averages.saturatedFatG, 0);
  assert.equal(summary.compliance.satFatDaysOk, 0);
  assert.equal(summary.compliance.sugarDaysOk, 0);
  assert.equal(summary.compliance.fiberDaysOk, 0);
  assert.equal(summary.compliance.vitDDaysOk, 0);
  assert.ok(summary.highlights.length >= 2 && summary.highlights.length <= 4);
});

test('buildLabsPdfHtml escapa HTML, incluye perfil con IMC, objetivos y múltiples analíticas con marcadores extra', () => {
  const profile = { weightKg: 76, heightCm: 176, sex: 'male' as const, age: 40 };
  const reports: LabReport[] = [
    {
      id: 2,
      reportDate: '2026-12-15',
      totalCholesterol: 218,
      ldl: 138,
      hdl: 52,
      triglycerides: 118,
      glucose: 91,
      hba1c: 5.4,
      vitaminD: 26,
      extraMarkers: [
        {
          name: 'Ferritina <test>',
          value: 18,
          unit: 'ng/mL & Co',
          status: 'low',
          dietaryNote: 'Tomar con "vitamina C" & \'legumbres\'',
        },
      ],
      notes: '<script>alert("xss")</script> Control anual & revisión',
      createdAt: '2026-12-15T10:00:00Z',
    },
    {
      id: 1,
      reportDate: '2026-06-10',
      totalCholesterol: 242,
      ldl: 162,
      hdl: 44,
      triglycerides: 145,
      glucose: 96,
      hba1c: null,
      vitaminD: 17,
      extraMarkers: [],
      notes: 'Primera analítica',
      createdAt: '2026-06-10T10:00:00Z',
    },
  ];
  const targets = {
    ...computeTargetsFromLabReport(reports[0], profile),
    rationale: ['Regla <especial> & "prioritaria"'],
  };

  const html = buildLabsPdfHtml({
    reports,
    targets,
    userProfile: profile,
    generatedAt: '2026-12-27',
  });

  // Escapado HTML estricto
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(html.includes('Ferritina &lt;test&gt;'));
  assert.ok(html.includes('ng/mL &amp; Co'));
  assert.ok(html.includes('Tomar con &quot;vitamina C&quot; &amp; &#39;legumbres&#39;'));
  assert.ok(html.includes('Regla &lt;especial&gt; &amp; &quot;prioritaria&quot;'));

  // Perfil físico e IMC
  assert.ok(html.includes('76 kg'));
  assert.ok(html.includes('176 cm'));
  assert.ok(html.includes('Hombre'));
  assert.ok(html.includes('40 años'));
  assert.ok(html.includes('24.5 (Normopeso)'));

  // Objetivos diarios
  assert.ok(html.includes(`${targets.targetCalories} kcal`));
  assert.ok(html.includes(`${targets.maxSaturatedFatG} g`));
  assert.ok(html.includes(`${targets.minFiberG} g`));

  // Múltiples informes y marcadores extra
  assert.ok(html.includes('2026-12-15'));
  assert.ok(html.includes('2026-06-10'));
  assert.ok(html.includes('Primera analítica'));
  assert.ok(html.includes('Marcadores adicionales'));
  assert.ok(html.includes('2026-12-27'));
});
