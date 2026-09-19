import pool from "./config/db.js";

async function runMigration() {
  const query = `
    CREATE TABLE IF NOT EXISTS comentarios (
        id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
        nombre VARCHAR(100) NOT NULL,
        calificacion INT NOT NULL CHECK (calificacion >= 1 AND calificacion <= 5),
        mensaje TEXT NOT NULL,
        estado VARCHAR(20) DEFAULT 'pendiente',
        fecha_creacion TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
    );
  `;
  try {
    await pool.query(query);
    console.log("Tabla comentarios creada correctamente.");
  } catch (err) {
    console.error("Error creando tabla:", err);
  } finally {
    process.exit(0);
  }
}

runMigration();
