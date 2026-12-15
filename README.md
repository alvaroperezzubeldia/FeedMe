<p align="center">
  <img src="./assets/images/icon.png" alt="FeedMe icon" width="96" />
</p>

<h1 align="center">FeedMe</h1>

<p align="center">
  <strong>Seguimiento nutricional diario y control de biomarcadores (colesterol, glucemia y vitamina D) asistido por IA, 100 % local en tu dispositivo.</strong>
</p>

---

## Descripción

**FeedMe** es una aplicación móvil construida con **Expo y React Native** pensada para ayudarte a controlar tu alimentación diaria en función de tus propios resultados de analíticas de sangre (colesterol total, LDL, HDL, triglicéridos, glucosa, HbA1c y vitamina D).

A partir de tu última analítica, la app calcula automáticamente límites y objetivos diarios orientativos (grasas saturadas, grasas trans, azúcares añadidos, colesterol dietético, fibra, vitamina D, sodio y calorías) y te permite escanear platos, etiquetas nutricionales o describir comidas para ver al instante su impacto en tu día mediante un semáforo nutricional.

---

## Capturas de pantalla

<table>
  <tr>
    <td align="center">
      <img src="./docs/screenshots/today.png" alt="Pantalla Hoy" width="220" /><br />
      <sub><strong>Hoy</strong> — Resumen diario y objetivos</sub>
    </td>
    <td align="center">
      <img src="./docs/screenshots/scan.png" alt="Pantalla Escanear" width="220" /><br />
      <sub><strong>Escanear</strong> — Foto, texto y guardados</sub>
    </td>
    <td align="center">
      <img src="./docs/screenshots/advisor.png" alt="Pantalla Asesor" width="220" /><br />
      <sub><strong>Asesor</strong> — Chat nutricional con margen diario</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="./docs/screenshots/labs.png" alt="Pantalla Analítica" width="220" /><br />
      <sub><strong>Analítica</strong> — Objetivos y biomarcadores</sub>
    </td>
    <td align="center">
      <img src="./docs/screenshots/settings.png" alt="Pantalla Ajustes" width="220" /><br />
      <sub><strong>Ajustes</strong> — Proveedor de IA y privacidad</sub>
    </td>
    <td align="center">
      <sub><em>Capturas generadas con datos de ejemplo en formato móvil.</em></sub>
    </td>
  </tr>
</table>

---

## Funcionalidades principales

- **Resumen diario (`Hoy`)**: seguimiento de grasas saturadas, azúcares añadidos y naturales, fibra, vitamina D, colesterol dietético y calorías frente a tus objetivos del día, historial por fecha y detalle de cada comida registrada.
- **Escáner y registro de comidas (`Escanear`)**:
  - Análisis multimodal por **foto** (cámara o galería) con detección automática de **plato/menú** o **etiqueta nutricional**, y desglose de múltiples alimentos en un mismo menú.
  - Registro por **texto libre** y **biblioteca de productos guardados** reutilizables.
  - Ajuste por multiplicadores de ración o gramos exactos, refinado del análisis con notas adicionales y vista previa del impacto diario antes de guardar.
- **Asesor nutricional (`Asesor`)**: consultas contextualizadas con tu margen nutricional restante del día, soporte para adjuntar fotos (por ejemplo, de tu nevera o despensa), memoria de conversación diaria y preferencias alimentarias persistentes.
- **Analíticas de sangre y objetivos (`Analítica`)**:
  - Importación asistida por IA desde **PDF o imagen** del informe, o introducción manual de valores.
  - Clasificación visual tipo semáforo para colesterol total, LDL, HDL, triglicéridos, glucosa, HbA1c y vitamina D.
  - Cálculo automático (y editable manualmente) de tus objetivos nutricionales diarios.
- **Ajustes y control de datos (`Ajustes`)**: selección de proveedor de IA (Gemini u OpenRouter), selección de modelo con visión, prueba de conexión y borrado completo de datos y claves.

---

## Arquitectura sin servidor y almacenamiento local

FeedMe sigue una arquitectura **local-first sin servidor propio (serverless / no backend)**:

- **Sin backend ni cuentas de usuario**: no existe ningún servidor de FeedMe que reciba, sincronice o almacene tu información personal.
- **Base de datos local (`expo-sqlite`)**: todas tus comidas, productos guardados, analíticas, objetivos diarios, historial del asesor y preferencias se almacenan únicamente en tu dispositivo dentro de una base de datos SQLite local (`feedme.db`).
- **Almacenamiento seguro de claves (`expo-secure-store`)**: tus API keys se guardan localmente usando el almacenamiento seguro del sistema operativo en iOS/Android (en entorno web se utiliza `localStorage`).
- **Control total**: puedes eliminar todos los datos locales y todas las API keys en cualquier momento desde la pestaña **Ajustes**.

---

## Uso de IA y API Keys (BYOK: Gemini y OpenRouter)

La aplicación funciona bajo el modelo **Bring Your Own Key (BYOK)**: tu dispositivo se conecta directamente a la API del proveedor que elijas en **Ajustes**:

1. **Google Gemini API (Google AI Studio)** — modelos con visión como `gemini-3.5-flash-lite`, `gemini-3.5-flash` o `gemini-flash-latest`, con respaldo automático entre modelos si alguno está temporalmente saturado.
2. **OpenRouter** — soporte para modelos gratuitos con visión (por ejemplo `openrouter/free`, `google/gemma-4-31b-it:free` o `google/gemma-4-26b-a4b-it:free`), con descubrimiento dinámico de modelos gratuitos disponibles y respaldo automático.

> [!WARNING]
> **Privacidad al usar modelos gratuitos (Free Tier)**
>
> Aunque FeedMe no tiene servidor propio y tus datos se guardan en local, cuando ejecutas un análisis con IA tu dispositivo envía directamente al proveedor seleccionado (**Google Gemini** u **OpenRouter**) la consulta y, en su caso, la imagen o el archivo PDF adjunto.
>
> **Al utilizar planes o modelos gratuitos** (como el Free Tier de Google AI Studio o los modelos `:free` / `openrouter/free` en OpenRouter), **debe asumirse que los proveedores pueden registrar y utilizar los datos enviados (fotos de comidas, etiquetas, texto o informes de analíticas) para mejorar y entrenar sus modelos**, conforme a las condiciones de servicio de sus capas gratuitas.
>
> **Recomendaciones de privacidad:**
> - Si no deseas enviar un informe médico completo a un modelo gratuito, **introduce los valores de tu analítica manualmente** en la pestaña **Analítica** o anonimiza/recorta antes tus datos personales identificativos. Ten en cuenta que, aunque la entrada manual no envía ningún archivo a la IA, los valores numéricos de tu última analítica guardada sí se incluyen como contexto en cada análisis de comidas y consulta al asesor.
> - Si necesitas garantías de no entrenamiento sobre tus prompts e imágenes, configura una cuenta o plan de pago en el proveedor con políticas de retención cero / no entrenamiento activadas.

---

## Aviso médico

> [!NOTE]
> FeedMe es una herramienta de apoyo informativo y educativo. Los cálculos nutricionales estimados por IA y los objetivos diarios derivados de los biomarcadores son **orientativos** y **no sustituyen en ningún caso el criterio, diagnóstico ni tratamiento pautado por un médico o nutricionista**.

---

## Stack tecnológico

- **Framework:** Expo (`~58`) + React Native (`0.88`) + React (`19`)
- **Navegación:** Expo Router (`~58`, enrutado basado en archivos en `app/`)
- **Lenguaje:** TypeScript (`~6`)
- **Persistencia local:** `expo-sqlite` + `expo-secure-store`
- **Multimedia y archivos:** `expo-image-picker`, `expo-image-manipulator`, `expo-document-picker`, `expo-file-system`
- **Tests:** Node test runner (`node --test`) con `tsconfig.test.json`

---

## Estructura del proyecto

```text
FeedMe/
├── app/                     # Rutas y pantallas de Expo Router
│   ├── (tabs)/              # Pestañas: Hoy, Escanear, Asesor, Analítica y Ajustes
│   └── meal/[id].tsx        # Detalle de una comida registrada
├── src/
│   ├── components/          # Componentes de interfaz reutilizables
│   ├── context/             # Estado global (FeedMeContext)
│   ├── db/                  # Esquema SQLite local y repositorio
│   ├── domain/              # Motor de objetivos, fechas y puntuación nutricional
│   ├── services/            # Clientes de IA (Gemini / OpenRouter), preparación de imágenes y SecureStore
│   ├── theme/               # Paleta de colores y tema
│   └── types/               # Modelos TypeScript
├── __tests__/               # Pruebas unitarias de lógica de dominio y parsers
├── assets/                  # Iconos, splash screen y fuentes
└── docs/screenshots/        # Capturas de la aplicación para documentación
```

---

## Instalación y desarrollo local

### Requisitos

- Node.js (`^22.13.0`, `^24.3.0` o `>=26.0.0`) y `npm`
- Dispositivo móvil con Expo Go o entorno nativo para Development Build (iOS / Android)
- Una API Key propia de [Google AI Studio (Gemini)](https://aistudio.google.com/apikey) o de [OpenRouter](https://openrouter.ai/keys)

### Puesta en marcha

```bash
# 1. Instalar dependencias
npm install

# 2. Arrancar el servidor de desarrollo de Expo
npm start
```

Otros comandos útiles:

```bash
npm run android     # Compilar y ejecutar en Android
npm run ios         # Compilar y ejecutar en iOS
npm run typecheck   # Comprobar tipos con TypeScript (tsc --noEmit)
npm test            # Ejecutar las pruebas unitarias
```

Una vez abierta la app, ve a **Ajustes**, selecciona **Gemini API** u **OpenRouter**, pega tu API Key y pulsa **Probar conexión** y **Guardar**.

---

## Licencia

Este proyecto se distribuye bajo la licencia MIT. Consulta el archivo [LICENSE](./LICENSE) para más información.
