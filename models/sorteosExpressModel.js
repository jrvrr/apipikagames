import pool from "../config/db.js";

let schemaPromise = null;

/**
 * Crea (si no existen) las tablas de Sorteos Express.
 * Se ejecuta una sola vez por proceso.
 */
export function ensureSorteosExpressSchema() {
  if (!schemaPromise) {
    schemaPromise = runSchema().catch((error) => {
      // Permitir reintento en el siguiente request si falló.
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

async function runSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sorteos_express (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      titulo VARCHAR(200) NOT NULL,
      descripcion TEXT DEFAULT '',
      estado VARCHAR(20) NOT NULL DEFAULT 'activo',
      plataforma VARCHAR(20) DEFAULT 'instagram',
      cantidad_ganadores INT NOT NULL DEFAULT 1,
      premios JSONB NOT NULL DEFAULT '[]'::jsonb,
      criterio_comparacion VARCHAR(20) NOT NULL DEFAULT 'comentarios',
      modo_participacion VARCHAR(20) NOT NULL DEFAULT 'union',
      incluir_participaciones BOOLEAN NOT NULL DEFAULT FALSE,
      programado_para TIMESTAMPTZ,
      participantes_manuales JSONB NOT NULL DEFAULT '[]'::jsonb,
      expira_en TIMESTAMPTZ,
      seed VARCHAR(80),
      ganadores JSONB NOT NULL DEFAULT '[]'::jsonb,
      admin_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sorteos_express_fuentes (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      sorteo_express_id UUID REFERENCES sorteos_express(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      plataforma VARCHAR(20) NOT NULL DEFAULT 'instagram',
      comentarios_count INT NOT NULL DEFAULT 0,
      comentarios_totales INT,
      likes_count INT,
      imagen_url TEXT,
      cuenta VARCHAR(200),
      caption TEXT,
      participantes JSONB NOT NULL DEFAULT '[]'::jsonb,
      estado_extraccion VARCHAR(20) NOT NULL DEFAULT 'pendiente',
      error_extraccion TEXT,
      apify_run_id TEXT,
      apify_likes_run_id TEXT,
      limite INT DEFAULT 500,
      ultima_extraccion TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sorteos_express_participaciones (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      sorteo_express_id UUID NOT NULL REFERENCES sorteos_express(id) ON DELETE CASCADE,
      username VARCHAR(120) NOT NULL,
      nombre VARCHAR(150),
      correo VARCHAR(200),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (sorteo_express_id, username)
    );
  `);

  // Columnas añadidas después de la primera versión (seguro para bases existentes).
  await pool.query(`
    ALTER TABLE sorteos_express
      ADD COLUMN IF NOT EXISTS incluir_participaciones BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS premios JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS participantes_manuales JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS expira_en TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS seed VARCHAR(80),
      ADD COLUMN IF NOT EXISTS ganadores JSONB NOT NULL DEFAULT '[]'::jsonb;
  `);

  await pool.query(`
    ALTER TABLE sorteos_express_fuentes
      ADD COLUMN IF NOT EXISTS comentarios_totales INT,
      ADD COLUMN IF NOT EXISTS apify_likes_run_id TEXT,
      ADD COLUMN IF NOT EXISTS limite INT DEFAULT 500,
      ADD COLUMN IF NOT EXISTS caption TEXT;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_sorteos_express_estado
      ON sorteos_express (estado, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sorteos_express_expira_en
      ON sorteos_express (expira_en)
      WHERE expira_en IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_sorteos_express_fuentes_sorteo
      ON sorteos_express_fuentes (sorteo_express_id);
  `);

  await pool.query(`CREATE EXTENSION IF NOT EXISTS pg_cron;`);
  await pool.query(`
    SELECT cron.schedule(
      'delete-expired-sorteos-express',
      '* * * * *',
      $$DELETE FROM public.sorteos_express
         WHERE expira_en IS NOT NULL
           AND expira_en <= NOW()$$
    );
  `);

  console.log("✅ Esquema de Sorteos Express listo");
  console.log("✅ Limpieza de sorteos express programada cada minuto");
}

/** Pasa a 'activo' los sorteos programados cuya fecha ya llegó. */
export async function activarSorteosProgramados() {
  await pool.query(`
    UPDATE sorteos_express
       SET estado = 'activo', updated_at = NOW()
     WHERE estado = 'programado'
       AND programado_para IS NOT NULL
       AND programado_para <= NOW()
  `);
}

/** Elimina previews huérfanas viejas. */
export async function limpiarPreviewsAntiguas() {
  await pool.query(`
    DELETE FROM sorteos_express_fuentes
     WHERE sorteo_express_id IS NULL
       AND created_at < NOW() - INTERVAL '2 days'
  `);
}

export async function limpiarSorteosExpirados() {
  const { rowCount } = await pool.query(`
    DELETE FROM sorteos_express
     WHERE expira_en IS NOT NULL
       AND expira_en <= NOW()
  `);
  return rowCount || 0;
}
