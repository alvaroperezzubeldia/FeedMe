import * as SQLite from 'expo-sqlite';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = initDatabase();
  }
  return dbPromise;
}

async function initDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync('feedme.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lab_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_date TEXT NOT NULL,
      total_cholesterol REAL,
      ldl REAL,
      hdl REAL,
      triglycerides REAL,
      glucose REAL,
      hba1c REAL,
      vitamin_d REAL,
      extra_markers_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_targets (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      max_saturated_fat_g REAL NOT NULL,
      max_trans_fat_g REAL NOT NULL,
      max_sugar_g REAL NOT NULL,
      max_cholesterol_mg REAL NOT NULL,
      min_fiber_g REAL NOT NULL,
      min_vitamin_d_mcg REAL NOT NULL DEFAULT 15,
      max_sodium_mg REAL NOT NULL,
      target_calories REAL NOT NULL,
      source TEXT NOT NULL,
      rationale_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meal_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      logged_at TEXT NOT NULL,
      date_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      brand TEXT,
      image_uri TEXT,
      serving_description TEXT NOT NULL,
      serving_multiplier REAL NOT NULL DEFAULT 1,
      consumed_grams REAL,
      nutrients_json TEXT NOT NULL,
      verdict TEXT NOT NULL,
      verdict_reason TEXT NOT NULL,
      recommendation TEXT NOT NULL,
      ingredients_json TEXT NOT NULL DEFAULT '[]',
      warnings_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS advisor_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      question TEXT NOT NULL,
      response_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_foods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      brand TEXT,
      kind TEXT NOT NULL,
      serving_description TEXT NOT NULL,
      serving_grams REAL,
      nutrients_per_serving_json TEXT NOT NULL,
      nutrients_per_100g_json TEXT,
      verdict TEXT NOT NULL,
      verdict_reason TEXT NOT NULL,
      cholesterol_effect TEXT NOT NULL DEFAULT 'neutral',
      cholesterol_note TEXT NOT NULL DEFAULT '',
      recommendation TEXT NOT NULL DEFAULT '',
      image_uri TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_meal_logs_date_key ON meal_logs (date_key);
    CREATE INDEX IF NOT EXISTS idx_lab_reports_date ON lab_reports (report_date DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_advisor_messages_date ON advisor_messages (date_key, id ASC);
    CREATE INDEX IF NOT EXISTS idx_saved_foods_updated ON saved_foods (updated_at DESC, id DESC);
  `);

  // Migraciones incrementales seguras para instalaciones existentes
  try {
    await db.execAsync(`ALTER TABLE lab_reports ADD COLUMN vitamin_d REAL;`);
  } catch {
    // la columna ya existe
  }
  try {
    await db.execAsync(
      `ALTER TABLE daily_targets ADD COLUMN min_vitamin_d_mcg REAL NOT NULL DEFAULT 15;`
    );
  } catch {
    // la columna ya existe
  }
  try {
    await db.execAsync(
      `ALTER TABLE lab_reports ADD COLUMN extra_markers_json TEXT NOT NULL DEFAULT '[]';`
    );
  } catch {
    // la columna ya existe
  }
  try {
    await db.execAsync(
      `ALTER TABLE daily_targets ADD COLUMN min_protein_g REAL NOT NULL DEFAULT 50;`
    );
  } catch {
    // la columna ya existe
  }
  // Verificar que la columna existe efectivamente (el ALTER TABLE puede haber fallado
  // en silencio por un motivo distinto de «columna duplicada»).
  const targetsCols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(daily_targets)`);
  if (!targetsCols.some((c) => c.name === 'min_protein_g')) {
    throw new Error('Schema migration failed: min_protein_g column missing from daily_targets');
  }

  return db;
}
