import pool from "./config/db.js";

async function run() {
  try {
    console.log("Adding column 'estado' to 'compras' table...");
    await pool.query("ALTER TABLE compras ADD COLUMN IF NOT EXISTS estado VARCHAR(20) DEFAULT 'completado';");
    console.log("Column 'estado' added successfully (or already existed).");
  } catch (err) {
    console.error("Error altering table:", err.message);
  } finally {
    process.exit();
  }
}

run();
