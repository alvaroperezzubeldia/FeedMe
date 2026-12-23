import {
  DailyTargets,
  FoodScanMode,
  LabReport,
  NutritionFacts,
  SavedFood,
  UserProfile,
} from '@/src/types/models';
import { computeBmi } from '@/src/domain/targetsEngine';

function buildSavedFoodsBlock(savedFoods: SavedFood[] = []): string {
  if (savedFoods.length === 0) return '';
  const compact = savedFoods.slice(0, 35).map((f) => {
    const label = f.brand ? `${f.name} (${f.brand})` : f.name;
    const n = f.nutrientsPerServing;
    const per100 = f.nutrientsPer100g
      ? ` | por 100g: kcal=${f.nutrientsPer100g.calories}, sat=${f.nutrientsPer100g.saturatedFatG}g, azucAñad=${f.nutrientsPer100g.addedSugarG}g, azucNat=${f.nutrientsPer100g.naturalSugarG}g, fibra=${f.nutrientsPer100g.fiberG}g, vitD=${f.nutrientsPer100g.vitaminDMcg}µg`
      : '';
    return `- "${label}" [${f.servingDescription}]: kcal=${n.calories}, grasas=${n.totalFatG}g, sat=${n.saturatedFatG}g, azucAñad=${n.addedSugarG}g, azucNat=${n.naturalSugarG}g, fibra=${n.fiberG}g, col=${n.cholesterolMg}mg, vitD=${n.vitaminDMcg}µg${per100}`;
  });
  return `\nPRODUCTOS GUARDADOS DEL USUARIO (si el texto menciona cualquiera de ellos por nombre o marca, USA EXACTAMENTE estos valores escalados a la cantidad indicada en vez de estimarlos):\n${compact.join('\n')}`;
}

function buildClinicalContext(
  labReport: LabReport | null,
  targets: DailyTargets,
  consumedToday: NutritionFacts,
  userProfile?: UserProfile | null
): string {
  const profileParts: string[] = [];
  const allowProfileShare = userProfile?.shareWithAI !== false;
  if (allowProfileShare) {
    if (userProfile?.sex) {
      profileParts.push(userProfile.sex === 'male' ? 'Hombre' : 'Mujer');
    }
    if (userProfile?.age) profileParts.push(`${userProfile.age} años`);
    if (userProfile?.weightKg) profileParts.push(`${userProfile.weightKg} kg`);
    if (userProfile?.heightCm) profileParts.push(`${userProfile.heightCm} cm`);
    const bmi = computeBmi(userProfile);
    if (bmi) profileParts.push(`IMC ${bmi.value} (${bmi.label})`);
  }

  const profileLine =
    profileParts.length > 0
      ? `Perfil físico del usuario: ${profileParts.join(', ')}.`
      : 'Perfil físico del usuario: no compartido.';

  const extraMarkersText =
    labReport && labReport.extraMarkers && labReport.extraMarkers.length > 0
      ? ` Otros parámetros del informe: ${labReport.extraMarkers
          .map(
            (m) =>
              `${m.name}=${m.value} ${m.unit} (${
                m.status === 'high' ? 'ALTO' : m.status === 'low' ? 'BAJO' : 'normal'
              }${m.dietaryNote ? ` - ${m.dietaryNote}` : ''})`
          )
          .join('; ')}.`
      : '';

  const labSummary = labReport
    ? `Analítica del usuario (${labReport.reportDate}): Colesterol total=${labReport.totalCholesterol ?? 'N/D'} mg/dL, LDL=${labReport.ldl ?? 'N/D'} mg/dL, HDL=${labReport.hdl ?? 'N/D'} mg/dL, Triglicéridos=${labReport.triglycerides ?? 'N/D'} mg/dL, Glucosa=${labReport.glucose ?? 'N/D'} mg/dL, HbA1c=${labReport.hba1c ?? 'N/D'}%, Vitamina D (25-OH)=${labReport.vitaminD ?? 'N/D'} ng/mL.${extraMarkersText}`
    : 'El usuario aún no ha cargado su analítica de sangre; aplica criterios preventivos de control de colesterol y azúcares.';

  // Si el usuario no comparte su perfil físico, sustituir el objetivo de proteínas
  // personalizado (derivado del peso) por el valor de referencia de población (50 g),
  // para no permitir inferir el peso corporal a través de este dato derivado.
  const displayProteinG = allowProfileShare ? targets.minProteinG : 50;

  const targetSummary = `Objetivos diarios del usuario: grasas saturadas ≤ ${targets.maxSaturatedFatG}g, grasas trans = 0g, azúcares añadidos/libres ≤ ${targets.maxSugarG}g (solo añadidos y libres, NO fruta entera), colesterol dietético ≤ ${targets.maxCholesterolMg}mg, fibra ≥ ${targets.minFiberG}g, proteínas ≥ ${displayProteinG}g, vitamina D ≥ ${targets.minVitaminDMcg} µg, sodio ≤ ${targets.maxSodiumMg}mg, calorías ~${targets.targetCalories} kcal.`;

  const todaySummary = `Lleva consumido ese día: grasas saturadas ${consumedToday.saturatedFatG}g, azúcares añadidos/libres ${consumedToday.addedSugarG ?? 0}g, azúcares naturales ${consumedToday.naturalSugarG ?? 0}g, fibra ${consumedToday.fiberG}g, proteínas ${consumedToday.proteinG}g, sodio ${consumedToday.sodiumMg}mg, vitamina D ${consumedToday.vitaminDMcg ?? 0} µg, calorías ${consumedToday.calories} kcal.`;

  return `${profileLine}\n${labSummary}\n${targetSummary}\n${todaySummary}`;
}

const NUTRITION_SCHEMA_BLOCK = `{
  "kind": "dish" | "label" | "text",
  "name": "Nombre claro del plato, producto o resumen de la toma",
  "brand": "Marca si es visible o null",
  "servingDescription": "Ej: '1 plato mediano (~300 g)' o '1 ración (30 g)'",
  "servingGrams": 100,
  "confidence": "high" | "medium" | "low",
  "ingredients": ["ingrediente 1", "ingrediente 2"],
  "nutrientsPerServing": {
    "calories": 0,
    "totalFatG": 0,
    "saturatedFatG": 0,
    "transFatG": 0,
    "unsaturatedFatG": 0,
    "carbsG": 0,
    "sugarG": 0,
    "addedSugarG": 0,
    "naturalSugarG": 0,
    "fiberG": 0,
    "proteinG": 0,
    "sodiumMg": 0,
    "cholesterolMg": 0,
    "vitaminDMcg": 0
  },
  "nutrientsPer100g": null o el mismo objeto de nutrientes por cada 100g (OBLIGATORIO si kind == "label", opcional si kind == "dish" o "text"),
  "verdict": "green" | "amber" | "red",
  "verdictReason": "Explicación directa de 1-2 frases conectada a grasas saturadas, azúcares, colesterol y vitamina D del usuario.",
  "cholesterolEffect": "helps_lower" | "neutral" | "may_raise",
  "cholesterolNote": "1 frase muy breve indicando si este alimento ayuda activamente a bajar el colesterol (ej. avena, legumbres, nueces, pescado azul, aceite de oliva), si es neutro/no contribuye a bajarlo aunque sea sano (ej. plátano: sin grasas saturadas pero aporta azúcares naturales y no baja el LDL de forma destacada), o si puede subirlo por grasas saturadas/trans.",
  "recommendation": "Consejo práctico breve (ej. reducir ración, combinar con fibra o sumar alimentos ricos en vitamina D como pescado azul/lácteos enriquecidos).",
  "warnings": ["Avisos breves si hay grasas trans, aceite de palma, exceso de saturadas o azúcares añadidos"],
  "items": [
    {
      "name": "Nombre del alimento o plato individual",
      "servingDescription": "Ej: '1 ración (150 g)'",
      "servingGrams": 150,
      "nutrients": {
        "calories": 0,
        "totalFatG": 0,
        "saturatedFatG": 0,
        "transFatG": 0,
        "unsaturatedFatG": 0,
        "carbsG": 0,
        "sugarG": 0,
        "fiberG": 0,
        "proteinG": 0,
        "sodiumMg": 0,
        "cholesterolMg": 0,
        "vitaminDMcg": 0
      },
      "verdict": "green" | "amber" | "red",
      "verdictReason": "Motivo breve de 1 frase para este alimento"
    }
  ]
}`;

export function buildFoodAnalysisPrompt(params: {
  mode: FoodScanMode;
  labReport: LabReport | null;
  targets: DailyTargets;
  consumedToday: NutritionFacts;
  userProfile?: UserProfile | null;
  userNote?: string;
}): string {
  const { mode, labReport, targets, consumedToday, userProfile, userNote } = params;

  const modeInstruction =
    mode === 'auto'
      ? 'Primero detecta automáticamente si la imagen muestra un PLATO ELABORADO ("dish") o una ETIQUETA NUTRICIONAL / ENVASE ("label").'
      : mode === 'label'
      ? 'El usuario indica que la imagen es una ETIQUETA NUTRICIONAL ("label"). Extrae los valores exactos visibles por 100g y por ración.'
      : 'El usuario indica que la imagen es un PLATO ELABORADO ("dish"). Identifica ingredientes y estima una ración realista.';

  const noteBlock = userNote?.trim()
    ? `\nNota adicional del usuario sobre el plato o ración: "${userNote.trim()}". Tenla muy en cuenta para el cálculo.`
    : '';

  return `Eres un nutricionista clínico experto en salud cardiovascular, control de colesterol y déficit de vitamina D. Responde SIEMPRE en español y EXCLUSIVAMENTE con un objeto JSON válido (sin texto adicional ni bloques markdown).

${modeInstruction}${noteBlock}
${buildClinicalContext(labReport, targets, consumedToday, userProfile)}

Devuelve EXACTAMENTE esta estructura JSON (usa números >= 0, nunca texto en campos numéricos; vitaminDMcg va en microgramos µg):
${NUTRITION_SCHEMA_BLOCK}

Reglas:
- AZÚCARES SEPARADOS (OBLIGATORIO): separa SIEMPRE "addedSugarG" (azúcares añadidos/libres: azúcar de mesa, miel, jarabes, bollería, galletas, refrescos, zumos, salsas azucaradas) de "naturalSugarG" (azúcares intrínsecos naturales de fruta entera, verdura o leche/yogur natural sin azúcar). Por ejemplo, un plátano entero tiene addedSugarG=0, naturalSugarG=14, sugarG=14. El límite estricto del usuario aplica a addedSugarG.
- Si kind == "label": prioriza lectura exacta de grasas totales, grasas saturadas, hidratos, azúcares y vitamina D si figura. Si la tabla solo muestra por 100g, pon nutrientsPer100g con esos valores y estima una ración razonable en nutrientsPerServing y servingGrams.
- Si kind == "dish": sé realista con aceites, salsas, quesos, embutidos o frituras visibles, y estima vitaminDMcg (pescado azul, huevos, lácteos enriquecidos, setas, etc.).
- DESGLOSE MÚLTIPLE: si en la foto aparecen 2 o más alimentos/platos/bebidas claramente diferenciables (por ejemplo un menú, una bandeja con plato + ensalada + pan + postre, o varios envases), DESGLÓSALOS obligatoriamente como elementos separados dentro del array "items", y pon en nutrientsPerServing la suma de todos ellos. Si solo hay un plato único o una única etiqueta, devuelve "items": [].
- EFECTO EN COLESTEROL: indica SIEMPRE "cholesterolEffect" ("helps_lower" si contiene fibra soluble beta-glucanos/pectina alta, omega-3, fitoesteroles o grasas insaturadas que ayudan activamente a reducir el LDL; "neutral" si no sube el colesterol pero tampoco aporta algo relevante para bajarlo, como un plátano con azúcar natural; "may_raise" si es alto en grasas saturadas o trans) y explícalo en 1 frase clara en "cholesterolNote".
- Si el usuario tiene la vitamina D baja (<30 ng/mL), valora positivamente los alimentos ricos en vitamina D en verdictReason/recommendation.
- Usa verdict="green" si encaja bien con el control de colesterol/azúcar, "amber" si conviene moderar la ración y "red" si es alto en grasas saturadas, grasas trans o azúcares para su perfil.`;
}

export function buildFoodTextPrompt(params: {
  description: string;
  labReport: LabReport | null;
  targets: DailyTargets;
  consumedToday: NutritionFacts;
  userProfile?: UserProfile | null;
  savedFoods?: SavedFood[];
}): string {
  const { description, labReport, targets, consumedToday, userProfile, savedFoods } = params;

  return `Eres un nutricionista clínico experto en salud cardiovascular, control de colesterol y déficit de vitamina D. Responde SIEMPRE en español y EXCLUSIVAMENTE con un objeto JSON válido (sin texto adicional ni bloques markdown).

El usuario describe por texto un plato o conjunto de alimentos que va a tomar o ha tomado ese día:
"${description.trim()}"

${buildClinicalContext(labReport, targets, consumedToday, userProfile)}${buildSavedFoodsBlock(savedFoods)}

Devuelve EXACTAMENTE esta estructura JSON con kind="text" (usa números >= 0, nunca texto en campos numéricos; vitaminDMcg va en microgramos µg):
${NUTRITION_SCHEMA_BLOCK}

Reglas:
- DESGLOSE MÚLTIPLE: si el texto describe 2 o más alimentos, platos o bebidas distintos (por ejemplo un menú con primero, segundo, pan, postre o café, o una lista de cosas tomadas durante el día), DESGLÓSALOS obligatoriamente como objetos individuales dentro de "items" (cada uno con sus propios nutrientes, semáforo y motivo breve) y pon en nutrientsPerServing la suma de todos. Si solo describe un alimento único, devuelve "items": [].
- Estima de forma realista grasas saturadas, azúcares, fibra, colesterol y vitamina D (µg).
- Si la vitamina D del usuario está baja (<30 ng/mL), destaca si la comida aporta vitamina D o sugiere un complemento rico en vitamina D compatible con colesterol bajo (ej. salmón, sardinas, caballa, leche/bebida enriquecida).
- Usa verdict="green" si encaja bien, "amber" si conviene moderar y "red" si es alto en grasas saturadas, trans o azúcares para su perfil.`;
}

export function buildRefineFoodPrompt(params: {
  baseName: string;
  baseServing: string;
  baseNutrients: NutritionFacts;
  additionNote: string;
  labReport: LabReport | null;
  targets: DailyTargets;
  consumedToday: NutritionFacts;
  userProfile?: UserProfile | null;
  savedFoods?: SavedFood[];
}): string {
  const {
    baseName,
    baseServing,
    baseNutrients,
    additionNote,
    labReport,
    targets,
    consumedToday,
    userProfile,
    savedFoods,
  } = params;

  return `Eres un nutricionista clínico experto en salud cardiovascular, control de colesterol y déficit de vitamina D. Responde SIEMPRE en español y EXCLUSIVAMENTE con un objeto JSON válido (sin texto adicional ni bloques markdown).

El usuario ya tiene analizado este alimento base (conserva sus nutrientes exactos):
- Alimento base: "${baseName}" (${baseServing})
- Nutrientes exactos del alimento base: ${JSON.stringify(baseNutrients)}

Ahora el usuario quiere RECALCULAR el conjunto añadiendo un acompañante o ajuste:
"${additionNote.trim()}"

${buildClinicalContext(labReport, targets, consumedToday, userProfile)}${buildSavedFoodsBlock(savedFoods)}

Devuelve EXACTAMENTE esta estructura JSON (usa números >= 0; vitaminDMcg en µg):
${NUTRITION_SCHEMA_BLOCK}

Reglas:
- Conserva intactos los nutrientes del alimento base como primer elemento de "items", y añade el/los acompañante(s) como elementos adicionales en "items" (si el usuario pide modificar o sustituir algo, ajusta en consecuencia).
- Pon en "nutrientsPerServing" la SUMA exacta de todos los elementos de "items".
- Separa siempre "addedSugarG" (azúcares añadidos/libres) y "naturalSugarG" (azúcares naturales).
- Recalcula "verdict", "verdictReason", "cholesterolEffect", "cholesterolNote" y "recommendation" para el conjunto completo.`;
}

export function buildAdvisorPrompt(params: {
  question: string;
  labReport: LabReport | null;
  targets: DailyTargets;
  consumedToday: NutritionFacts;
  userProfile?: UserProfile | null;
  preferences?: string[];
  history?: Array<{ question: string; answer: string }>;
  hasImage?: boolean;
}): string {
  const {
    question,
    labReport,
    targets,
    consumedToday,
    userProfile,
    preferences = [],
    history = [],
    hasImage = false,
  } = params;

  const remSat = Math.max(0, Math.round((targets.maxSaturatedFatG - consumedToday.saturatedFatG) * 10) / 10);
  const remSugar = Math.max(0, Math.round((targets.maxSugarG - (consumedToday.addedSugarG ?? 0)) * 10) / 10);
  const remFiber = Math.max(0, Math.round((targets.minFiberG - consumedToday.fiberG) * 10) / 10);
  const remVitD = Math.max(0, Math.round((targets.minVitaminDMcg - (consumedToday.vitaminDMcg ?? 0)) * 10) / 10);
  const remCal = Math.max(0, Math.round(targets.targetCalories - consumedToday.calories));

  const prefBlock =
    preferences.length > 0
      ? `\nPreferencias y exclusiones permanentes del usuario (RESPÉTALAS SIEMPRE y nunca recomiendes lo que no le gusta): ${preferences.join('; ')}.`
      : '\nPreferencias permanentes guardadas: ninguna todavía.';

  const imageBlock = hasImage
    ? '\nEl usuario ha adjuntado una FOTO (por ejemplo su frigorífico, despensa, ingredientes disponibles o la carta de un restaurante). Identifica qué alimentos reales se ven en la imagen y basa tus recomendaciones directamente en lo que aparece disponible (sin sugerir lo que no le gusta).'
    : '';

  const recentHistory = history.slice(-6);
  const historyBlock =
    recentHistory.length > 0
      ? `\nConversación previa DE HOY (tenla en cuenta para entender referencias o ajustes):\n${recentHistory
          .map((turn, idx) => `Turno ${idx + 1} - Usuario: "${turn.question}"\nTurno ${idx + 1} - Asesor: "${turn.answer}"`)
          .join('\n')}`
      : '';

  return `Eres un nutricionista clínico experto en salud cardiovascular, control de colesterol y déficit de vitamina D. Responde SIEMPRE en español y EXCLUSIVAMENTE con un objeto JSON válido (sin texto adicional ni bloques markdown).

${buildClinicalContext(labReport, targets, consumedToday, userProfile)}
Margen restante del día: grasas saturadas restantes=${remSat}g, azúcares restantes=${remSugar}g, fibra que falta=${remFiber}g, vitamina D que falta=${remVitD} µg, calorías restantes≈${remCal} kcal.${prefBlock}${imageBlock}${historyBlock}

Nueva consulta del usuario:
"${question.trim()}"

Devuelve EXACTAMENTE esta estructura JSON (usa números >= 0):
{
  "answer": "Respuesta clara, directa y práctica en 2-3 frases explicando si encaja con lo que le queda hoy o qué le conviene elegir.",
  "verdict": "green" | "amber" | "red",
  "cholesterolNote": "1 frase breve sobre el impacto en colesterol (si ayuda a bajarlo, es neutro o puede subirlo).",
  "estimatedImpact": null o (SI el usuario pregunta por un alimento o comida concreta para evaluar cuánto le afectaría hoy) {
    "name": "Nombre del alimento o comida consultada",
    "servingDescription": "Ej: '1 ración (150 g)'",
    "nutrients": {
      "calories": 0,
      "totalFatG": 0,
      "saturatedFatG": 0,
      "transFatG": 0,
      "unsaturatedFatG": 0,
      "carbsG": 0,
      "sugarG": 0,
      "fiberG": 0,
      "proteinG": 0,
      "sodiumMg": 0,
      "cholesterolMg": 0,
      "vitaminDMcg": 0
    }
  },
  "suggestions": [
    {
      "title": "Idea concreta de plato o tentempié",
      "portion": "Ej: '150 g + guarnición'",
      "why": "1 frase explicando por qué encaja con su margen restante, colesterol y/o vitamina D",
      "cholesterolEffect": "helps_lower" | "neutral" | "may_raise",
      "nutrients": {
        "calories": 0,
        "totalFatG": 0,
        "saturatedFatG": 0,
        "transFatG": 0,
        "unsaturatedFatG": 0,
        "carbsG": 0,
        "sugarG": 0,
        "fiberG": 0,
        "proteinG": 0,
        "sodiumMg": 0,
        "cholesterolMg": 0,
        "vitaminDMcg": 0
      }
    }
  ],
  "newPreferences": ["Incluye SOLO gustos, rechazos, alergias o intolerancias expresados explícitamente por el usuario en su nueva consulta actual (ej. 'No me gusta el brócoli', 'Intolerante a la lactosa'). NUNCA extraigas preferencias de la analítica ni de notas médicas. Si el usuario no menciona nada nuevo, devuelve []."],
  "offTopic": false
}

Reglas:
- ÁMBITO ESTRICTO (GUARDRAIL): solo puedes responder preguntas relacionadas con alimentación, comidas, recetas, ingredientes, nevera/despensa, etiquetas nutricionales, gustos/alergias alimentarias o parámetros de analítica (colesterol, triglicéridos, glucosa, vitamina D). Si el usuario pregunta cualquier otra cosa fuera de este ámbito (por ejemplo qué modelo de IA eres, programación, noticias, política, matemáticas o cultura general), devuelve OBLIGATORIAMENTE: "offTopic": true, "answer": "Soy el asistente de nutrición de FeedMe y solo puedo ayudarte con tus comidas, tu colesterol, tu vitamina D y tus límites diarios.", "cholesterolNote": "", "estimatedImpact": null, "suggestions": [], "newPreferences": [].
- Si la consulta SÍ es de nutrición ("offTopic": false): incluye entre 2 y 3 sugerencias prácticas en "suggestions" que respeten estrictamente el margen restante de grasas saturadas (${remSat}g) y azúcares (${remSugar}g), respeten las preferencias/exclusiones del usuario y ayuden a sumar fibra y vitamina D si le faltan.
- Si el usuario pregunta específicamente "¿puedo tomar X?" o "¿cuánto me afectaría X?", rellena SIEMPRE "estimatedImpact" con los nutrientes estimados de X.
- Si el usuario dice que no le gusta un alimento (por ejemplo "no me gustan las sardinas" o "odio el brócoli"), añádelo a "newPreferences" (ej. "No le gustan las sardinas") y ofrece alternativas sin ese alimento.`;
}

export function buildBloodReportPrompt(): string {
  return `Eres un asistente especializado en extraer parámetros de informes clínicos de análisis de sangre.
Analiza la imagen o PDF adjunto y devuelve EXCLUSIVAMENTE un objeto JSON válido (sin texto adicional ni markdown) con los valores encontrados.

Si un parámetro no aparece en el documento, devuelve null para ese campo.
Conversiones de unidades si fuera necesario:
- Colesterol total / LDL / HDL: si están en mmol/L, multiplicar por 38.67 para pasar a mg/dL.
- Triglicéridos: si están en mmol/L, multiplicar por 88.57 para pasar a mg/dL.
- Glucosa: si está en mmol/L, multiplicar por 18.02 para pasar a mg/dL.
- Vitamina D (25-OH Vitamina D / calcidiol): devolver en ng/mL (si aparece en nmol/L, dividir entre 2.496).

Estructura JSON exacta:
{
  "reportDate": "YYYY-MM-DD (fecha original de extracción o emisión del informe; muy importante conservar el año original si es de años anteriores, o null si no aparece)",
  "totalCholesterol": numero o null,
  "ldl": numero o null,
  "hdl": numero o null,
  "triglycerides": numero o null,
  "glucose": numero o null,
  "hba1c": numero o null,
  "vitaminD": numero o null,
  "extraMarkers": [
    {
      "name": "Nombre del otro parámetro alterado o relevante para la dieta (ej. Ácido úrico, Ferritina, Hierro, Vitamina B12, ALT/GPT, TSH)",
      "value": 0,
      "unit": "mg/dL o unidad del informe",
      "status": "low" | "normal" | "high",
      "dietaryNote": "1 frase breve con la implicación nutricional (ej. moderar carnes rojas y marisco)"
    }
  ],
  "notes": "Resumen breve en español de hallazgos relevantes del informe (máx 1 frase)"
}

Regla para extraMarkers: incluye SOLO parámetros fuera de rango ("high" o "low") o nutricionalmente relevantes que aparezcan en el informe además de los 7 campos principales (si no hay ninguno, devuelve []).`;
}
